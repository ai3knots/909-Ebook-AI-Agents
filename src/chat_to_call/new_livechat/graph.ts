import { StateGraph, START, END } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { NEW_LIVE_CHAT_TOOLS } from './tools';
import {
  NewLiveChatAgentState,
  LiveChatVisitorIntent,
  createNewLiveChatModel,
  extractMessageText,
} from './graph/state';
import { extractAuthorNameFromTurns } from './graph/nameExtractor';
import {
  analyzeSessionState,
  analyzeSchedulingTimezoneState,
  SessionStateAnalysis,
} from './graph/sessionAnalyzer';
import { buildLiveSessionStateBlock } from './graph/stateBlockBuilder';
import { evaluateNewLiveStageTransition } from './graph/stageEvaluator';
import {
  runDiscoveryPacingStage,
  runGhostwritingStage,
  runAudiobookStage,
  runMarketingStage,
  runChildrenBookStage,
  runPackagePitchStage,
  runContactCaptureStage,
  runObjectionHandlingStage,
  runCallSchedulingStage,
  routeToCurrentStage,
  shouldContinueToTools,
} from './graph/stageNodes';

export {
  NewLiveChatAgentState,
  createNewLiveChatModel,
  extractMessageText,
  extractAuthorNameFromTurns,
  analyzeSessionState,
  analyzeSchedulingTimezoneState,
  buildLiveSessionStateBlock,
};
export type { LiveChatVisitorIntent, SessionStateAnalysis };

// ============================================================================
// GRAPH ASSEMBLY & COMPILATION
// ============================================================================
const workflow = new StateGraph(NewLiveChatAgentState)
  .addNode('stage_evaluator', evaluateNewLiveStageTransition)
  .addNode('discovery_pacing', runDiscoveryPacingStage)
  .addNode('ghostwriting', runGhostwritingStage)
  .addNode('audiobook', runAudiobookStage)
  .addNode('marketing', runMarketingStage)
  .addNode('children_book', runChildrenBookStage)
  .addNode('package_pitch', runPackagePitchStage)
  .addNode('contact_capture', runContactCaptureStage)
  .addNode('objection_handling', runObjectionHandlingStage)
  .addNode('call_scheduling', runCallSchedulingStage)
  .addNode('tools', new ToolNode(NEW_LIVE_CHAT_TOOLS));

workflow.addEdge(START, 'stage_evaluator');

workflow.addConditionalEdges('stage_evaluator', routeToCurrentStage, [
  'discovery_pacing',
  'ghostwriting',
  'audiobook',
  'marketing',
  'children_book',
  'package_pitch',
  'contact_capture',
  'objection_handling',
  'call_scheduling',
]);

const stageNodes = [
  'discovery_pacing',
  'ghostwriting',
  'audiobook',
  'marketing',
  'children_book',
  'package_pitch',
  'contact_capture',
  'objection_handling',
  'call_scheduling',
] as const;

stageNodes.forEach((node) => {
  workflow.addConditionalEdges(node, shouldContinueToTools, ['tools', END]);
});

// After tools run, route back to the current stage so the LLM responds to the user
workflow.addConditionalEdges('tools', routeToCurrentStage, [
  'discovery_pacing',
  'ghostwriting',
  'audiobook',
  'marketing',
  'children_book',
  'package_pitch',
  'contact_capture',
  'objection_handling',
  'call_scheduling',
]);

export const newLiveChatGraph = workflow.compile();
