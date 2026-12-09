/**
 * Thin barrel re-exporting Chat-to-Call types, context aggregator, and call dispatcher.
 * Keeps all existing imports from '@/lib/chatToCall' 100% backward compatible.
 */
export type {
  ChatToCallContext,
  InitiateChatToCallParams,
  AggregateContextOverrides,
  PricingContinuityResult,
} from './chatToCall/types';
export { analyzeChatPricingContinuity } from './chatToCall/pricingContinuity';
export { aggregateChatContext } from './chatToCall/contextAggregator';
export { initiateChatToCall } from './chatToCall/callDispatcher';
