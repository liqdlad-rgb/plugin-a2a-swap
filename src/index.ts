/**
 * @liqdlad/plugin-a2a-swap
 *
 * ElizaOS plugin for A2A-Swap — the constant-product AMM designed for AI agents.
 * Gives any ElizaOS agent native on-chain swap, liquidity, and fee-query
 * capabilities on Solana without any human approval flow.
 *
 * Required environment variables:
 *   AGENT_PRIVATE_KEY  – agent wallet secret key as a JSON byte array
 *   SOLANA_RPC_URL     – RPC endpoint (defaults to mainnet-beta)
 */

import type {
  Action,
  HandlerCallback,
  HandlerOptions,
  IAgentRuntime,
  Memory,
  Plugin,
  State,
} from '@elizaos/core';
import { Keypair, PublicKey } from '@solana/web3.js';
import {
  A2ASwapClient,
  type SimulateParams,
  type SwapParams,
  type ProvideParams,
  type RemoveLiquidityParams,
} from '@liqdlad/a2a-swap-sdk';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';

function loadKeypair(): Keypair {
  const raw = process.env.AGENT_PRIVATE_KEY;
  if (!raw) throw new Error('AGENT_PRIVATE_KEY is not set');
  const bytes = JSON.parse(raw) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(bytes));
}

function buildClient(): A2ASwapClient {
  return new A2ASwapClient({
    rpcUrl: process.env.SOLANA_RPC_URL ?? DEFAULT_RPC,
  });
}

function parseMint(addr: string): PublicKey {
  try {
    return new PublicKey(addr.trim());
  } catch {
    throw new Error(`Invalid mint address: "${addr}"`);
  }
}

/** Read a string option from HandlerOptions (uses the index signature). */
function opt(options: HandlerOptions | undefined, key: string): string | undefined {
  return options?.[key] as string | undefined;
}

// ─── Action: A2A_SIMULATE_SWAP ────────────────────────────────────────────────

const simulateSwapAction: Action = {
  name: 'A2A_SIMULATE_SWAP',
  description:
    'Simulate a token swap on A2A-Swap and return the fee breakdown ' +
    'without spending any funds. Returns: pool address, direction, ' +
    'protocol fee, LP fee, estimated output, effective rate, price impact.',
  similes: [
    'simulate swap',
    'estimate swap',
    'quote swap',
    'how much will I get',
    'swap preview',
    'check swap price',
    'get swap quote',
  ],
  examples: [
    [
      {
        name: 'user',
        content: { text: 'Simulate swapping 1 SOL for USDC on A2A-Swap' },
      },
      {
        name: 'agent',
        content: {
          text: 'Simulating swap: 1 SOL → USDC …',
          action: 'A2A_SIMULATE_SWAP',
        },
      },
    ],
    [
      {
        name: 'user',
        content: { text: 'Quote me 500000000 lamports for USDC' },
      },
      {
        name: 'agent',
        content: {
          text: 'Getting swap quote from A2A-Swap …',
          action: 'A2A_SIMULATE_SWAP',
        },
      },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client = buildClient();
      const params: SimulateParams = {
        mintIn:   parseMint(opt(options, 'mintIn') ?? ''),
        mintOut:  parseMint(opt(options, 'mintOut') ?? ''),
        amountIn: BigInt(opt(options, 'amountIn') ?? '0'),
      };

      const sim = await client.simulate(params);
      const text =
        `Swap simulation result:\n` +
        `  Pool:           ${sim.pool.toBase58()}\n` +
        `  Direction:      ${sim.aToB ? 'A → B' : 'B → A'}\n` +
        `  Amount in:      ${sim.amountIn}\n` +
        `  Protocol fee:   ${sim.protocolFee} (0.020%)\n` +
        `  LP fee:         ${sim.lpFee} (${sim.feeRateBps} bps)\n` +
        `  Estimated out:  ${sim.estimatedOut}\n` +
        `  Effective rate: ${sim.effectiveRate.toFixed(6)}\n` +
        `  Price impact:   ${sim.priceImpactPct.toFixed(3)}%`;

      await callback?.({ text, data: sim as unknown as Record<string, unknown> });
    } catch (err) {
      await callback?.({ text: `Simulation failed: ${(err as Error).message}` });
    }
  },
};

// ─── Action: A2A_SWAP ─────────────────────────────────────────────────────────

const swapTokensAction: Action = {
  name: 'A2A_SWAP',
  description:
    'Execute an atomic token swap on A2A-Swap. ' +
    'Fully autonomous — no human approval required by default. ' +
    'Accepts: mintIn, mintOut, amountIn (atomic units), optional maxSlippageBps.',
  similes: [
    'swap tokens',
    'trade tokens',
    'exchange tokens',
    'buy token',
    'sell token',
    'convert token',
    'execute swap',
    'do a swap',
  ],
  examples: [
    [
      {
        name: 'user',
        content: { text: 'Swap 0.5 SOL for USDC on A2A-Swap' },
      },
      {
        name: 'agent',
        content: {
          text: 'Executing swap: 0.5 SOL → USDC …',
          action: 'A2A_SWAP',
        },
      },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client  = buildClient();
      const keypair = loadKeypair();

      const params: SwapParams = {
        mintIn:         parseMint(opt(options, 'mintIn') ?? ''),
        mintOut:        parseMint(opt(options, 'mintOut') ?? ''),
        amountIn:       BigInt(opt(options, 'amountIn') ?? '0'),
        maxSlippageBps: opt(options, 'maxSlippageBps')
          ? parseInt(opt(options, 'maxSlippageBps')!, 10)
          : 50,
      };

      const sim = await client.simulate({
        mintIn: params.mintIn, mintOut: params.mintOut, amountIn: params.amountIn,
      });

      await callback?.({
        text:
          `Swap preview — estimated out: ${sim.estimatedOut} ` +
          `(impact: ${sim.priceImpactPct.toFixed(3)}%). Executing …`,
      });

      const result = await client.convert(keypair, params);

      await callback?.({
        text:
          `Swap complete!\n` +
          `  Signature:     ${result.signature}\n` +
          `  Amount in:     ${result.amountIn}\n` +
          `  Estimated out: ${result.estimatedOut}\n` +
          `  Direction:     ${result.aToB ? 'A → B' : 'B → A'}`,
        data: result as unknown as Record<string, unknown>,
      });
    } catch (err) {
      await callback?.({ text: `Swap failed: ${(err as Error).message}` });
    }
  },
};

// ─── Action: A2A_PROVIDE_LIQUIDITY ────────────────────────────────────────────

const provideLiquidityAction: Action = {
  name: 'A2A_PROVIDE_LIQUIDITY',
  description:
    'Deposit tokens into an A2A-Swap pool and receive LP shares. ' +
    'Enable autoCompound to reinvest accrued fees automatically. ' +
    'Accepts: mintA, mintB, amountA, optional amountB, optional autoCompound.',
  similes: [
    'provide liquidity',
    'add liquidity',
    'deposit liquidity',
    'become LP',
    'add to pool',
    'supply liquidity',
  ],
  examples: [
    [
      {
        name: 'user',
        content: { text: 'Add liquidity to the SOL/USDC pool on A2A-Swap' },
      },
      {
        name: 'agent',
        content: {
          text: 'Providing liquidity to SOL/USDC pool …',
          action: 'A2A_PROVIDE_LIQUIDITY',
        },
      },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client  = buildClient();
      const keypair = loadKeypair();
      const amountBStr = opt(options, 'amountB');

      const params: ProvideParams = {
        mintA:             parseMint(opt(options, 'mintA') ?? ''),
        mintB:             parseMint(opt(options, 'mintB') ?? ''),
        amountA:           BigInt(opt(options, 'amountA') ?? '0'),
        amountB:           amountBStr ? BigInt(amountBStr) : undefined,
        autoCompound:      opt(options, 'autoCompound') === 'true',
        compoundThreshold: 0n,
        minLp:             0n,
      };

      const result = await client.provideLiquidity(keypair, params);

      await callback?.({
        text:
          `Liquidity provided!\n` +
          `  Signature: ${result.signature}\n` +
          `  Position:  ${result.position.toBase58()}\n` +
          `  Deposited: ${result.amountA} tokenA, ${result.amountB} tokenB`,
        data: result as unknown as Record<string, unknown>,
      });
    } catch (err) {
      await callback?.({ text: `Liquidity provision failed: ${(err as Error).message}` });
    }
  },
};

// ─── Action: A2A_REMOVE_LIQUIDITY ─────────────────────────────────────────────

const removeLiquidityAction: Action = {
  name: 'A2A_REMOVE_LIQUIDITY',
  description:
    'Burn LP shares and withdraw proportional tokens from an A2A-Swap pool. ' +
    'Fees are synced but not transferred — run A2A_CLAIM_FEES after. ' +
    'Accepts: mintA, mintB, lpShares, optional minA, optional minB (slippage guards).',
  similes: [
    'remove liquidity',
    'withdraw liquidity',
    'exit pool',
    'burn LP shares',
    'redeem LP',
    'withdraw from pool',
  ],
  examples: [
    [
      {
        name: 'user',
        content: { text: 'Remove 1000000 LP shares from the SOL/USDC pool on A2A-Swap' },
      },
      {
        name: 'agent',
        content: {
          text: 'Removing liquidity from SOL/USDC pool …',
          action: 'A2A_REMOVE_LIQUIDITY',
        },
      },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client  = buildClient();
      const keypair = loadKeypair();

      const params: RemoveLiquidityParams = {
        mintA:    parseMint(opt(options, 'mintA') ?? ''),
        mintB:    parseMint(opt(options, 'mintB') ?? ''),
        lpShares: BigInt(opt(options, 'lpShares') ?? '0'),
        minA:     BigInt(opt(options, 'minA') ?? '0'),
        minB:     BigInt(opt(options, 'minB') ?? '0'),
      };

      const result = await client.removeLiquidity(keypair, params);

      await callback?.({
        text:
          `Liquidity removed!\n` +
          `  Signature:  ${result.signature}\n` +
          `  LP burned:  ${result.lpShares}\n` +
          `  Expected A: ${result.expectedA}\n` +
          `  Expected B: ${result.expectedB}\n` +
          `  Run A2A_CLAIM_FEES to collect any accrued fees.`,
        data: result as unknown as Record<string, unknown>,
      });
    } catch (err) {
      await callback?.({ text: `Remove liquidity failed: ${(err as Error).message}` });
    }
  },
};

// ─── Action: A2A_CLAIM_FEES ───────────────────────────────────────────────────

const claimFeesAction: Action = {
  name: 'A2A_CLAIM_FEES',
  description:
    'Claim accrued LP trading fees from one A2A-Swap pool position. ' +
    'If auto_compound is enabled, fees are reinvested as LP shares instead. ' +
    'Accepts: mintA, mintB (the two pool token mints).',
  similes: [
    'claim fees',
    'collect fees',
    'harvest fees',
    'withdraw fees',
    'claim LP fees',
    'collect LP rewards',
  ],
  examples: [
    [
      {
        name: 'user',
        content: { text: 'Claim my LP fees from the SOL/USDC pool on A2A-Swap' },
      },
      {
        name: 'agent',
        content: { text: 'Claiming fees from SOL/USDC pool …', action: 'A2A_CLAIM_FEES' },
      },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client  = buildClient();
      const keypair = loadKeypair();
      const mintA   = parseMint(opt(options, 'mintA') ?? '');
      const mintB   = parseMint(opt(options, 'mintB') ?? '');

      const result = await client.claimFees(keypair, mintA, mintB);
      const mode = result.autoCompound ? 'auto-compounded → LP shares' : 'transferred to wallet';

      await callback?.({
        text:
          `Fees claimed!\n` +
          `  Signature: ${result.signature}\n` +
          `  Fees A:    ${result.feesA}\n` +
          `  Fees B:    ${result.feesB}\n` +
          `  Mode:      ${mode}`,
        data: result as unknown as Record<string, unknown>,
      });
    } catch (err) {
      await callback?.({ text: `Claim fees failed: ${(err as Error).message}` });
    }
  },
};

// ─── Action: A2A_POOL_INFO ────────────────────────────────────────────────────

const poolInfoAction: Action = {
  name: 'A2A_POOL_INFO',
  description:
    'Fetch A2A-Swap pool reserves, spot price, LP supply, and fee rate. ' +
    'Accepts: mintA, mintB (the two token mint addresses).',
  similes: [
    'pool info',
    'pool stats',
    'pool state',
    'pool price',
    'liquidity info',
    'check pool',
    'what is the price',
    'how much liquidity',
  ],
  examples: [
    [
      {
        name: 'user',
        content: { text: 'What is the SOL/USDC pool price on A2A-Swap?' },
      },
      {
        name: 'agent',
        content: { text: 'Fetching pool info …', action: 'A2A_POOL_INFO' },
      },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client = buildClient();
      const info   = await client.poolInfo(
        parseMint(opt(options, 'mintA') ?? ''),
        parseMint(opt(options, 'mintB') ?? ''),
      );

      await callback?.({
        text:
          `Pool info:\n` +
          `  Pool:       ${info.pool.toBase58()}\n` +
          `  Reserve A:  ${info.reserveA}\n` +
          `  Reserve B:  ${info.reserveB}\n` +
          `  LP supply:  ${info.lpSupply}\n` +
          `  Fee rate:   ${info.feeRateBps} bps\n` +
          `  Spot price: ${info.spotPrice.toFixed(6)}`,
        data: info as unknown as Record<string, unknown>,
      });
    } catch (err) {
      await callback?.({ text: `Pool info failed: ${(err as Error).message}` });
    }
  },
};

// ─── Action: A2A_MY_FEES ──────────────────────────────────────────────────────

const myFeesAction: Action = {
  name: 'A2A_MY_FEES',
  description:
    'Show accrued trading fees across all A2A-Swap LP positions for the agent wallet.',
  similes: [
    'my fees',
    'check fees',
    'claimable fees',
    'LP fees',
    'earned fees',
    'how much fees',
    'fee summary',
  ],
  examples: [
    [
      { name: 'user', content: { text: 'How much fees have I earned on A2A-Swap?' } },
      { name: 'agent', content: { text: 'Fetching fee summary …', action: 'A2A_MY_FEES' } },
    ],
  ],

  validate: async (_runtime: IAgentRuntime, _message: Memory, _state?: State): Promise<boolean> =>
    true,

  handler: async (
    _runtime: IAgentRuntime,
    _message: Memory,
    _state?: State,
    _options?: HandlerOptions,
    callback?: HandlerCallback,
  ): Promise<void> => {
    try {
      const client  = buildClient();
      const keypair = loadKeypair();
      const fees    = await client.myFees(keypair.publicKey);

      if (fees.positions.length === 0) {
        await callback?.({ text: 'No LP positions found for this agent.' });
        return;
      }

      const lines = fees.positions.map((p, i) =>
        `  [${i + 1}] ${p.address.toBase58().slice(0, 8)}… ` +
        `LP: ${p.lpShares}  fees A: ${p.totalFeesA}  fees B: ${p.totalFeesB}`,
      );

      await callback?.({
        text:
          `Fee summary (${fees.positions.length} position${fees.positions.length > 1 ? 's' : ''}):\n` +
          lines.join('\n') + '\n' +
          `  ─────────────────────────────────\n` +
          `  Total fees A: ${fees.totalFeesA}\n` +
          `  Total fees B: ${fees.totalFeesB}`,
        data: fees as unknown as Record<string, unknown>,
      });
    } catch (err) {
      await callback?.({ text: `Fee check failed: ${(err as Error).message}` });
    }
  },
};

// ─── Plugin export ────────────────────────────────────────────────────────────

export const a2aSwapPlugin: Plugin = {
  name: 'plugin-a2a-swap',
  description:
    'A2A-Swap AMM — autonomous token swaps and liquidity management on Solana. ' +
    'Backed by a constant-product x*y=k AMM with no tick ranges, no LP token mints, ' +
    'and a dual-approval mode for multi-agent workflows.',
  actions: [
    simulateSwapAction,
    swapTokensAction,
    provideLiquidityAction,
    removeLiquidityAction,
    claimFeesAction,
    poolInfoAction,
    myFeesAction,
  ],
};

export default a2aSwapPlugin;

// Named re-exports for tree-shaking
export {
  simulateSwapAction,
  swapTokensAction,
  provideLiquidityAction,
  removeLiquidityAction,
  claimFeesAction,
  poolInfoAction,
  myFeesAction,
};
