import { Plugin, Action } from '@elizaos/core';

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

declare const simulateSwapAction: Action;
declare const swapTokensAction: Action;
declare const provideLiquidityAction: Action;
declare const poolInfoAction: Action;
declare const myFeesAction: Action;
declare const a2aSwapPlugin: Plugin;

export { a2aSwapPlugin, a2aSwapPlugin as default, myFeesAction, poolInfoAction, provideLiquidityAction, simulateSwapAction, swapTokensAction };
