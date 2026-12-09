import type { BrandConfig } from '@/lib/brands';
import { saveLeadInfoTool } from './tools/saveLeadInfo.tool';
import { sendProposalEmailTool } from './tools/sendProposalEmail.tool';
import { triggerLiveOutboundCallTool } from './tools/triggerOutboundCall.tool';
import { scheduleFollowupCallTool } from './tools/scheduleFollowupCall.tool';

export {
  saveLeadInfoTool,
  sendProposalEmailTool,
  triggerLiveOutboundCallTool,
  scheduleFollowupCallTool,
};

/** Every live chat tool (the ToolNode can run any of them; each one checks its brand capability). */
export const NEW_LIVE_CHAT_TOOLS = [
  saveLeadInfoTool,
  sendProposalEmailTool,
  triggerLiveOutboundCallTool,
  scheduleFollowupCallTool,
];

/**
 * Tools the model is offered for a brand. Lead-only brands get only the lead-saving tool, so the
 * model cannot even attempt a call, a call schedule or a proposal email.
 */
export function getToolsForBrand(brand: BrandConfig) {
  const { capabilities } = brand;
  return [
    saveLeadInfoTool,
    ...(capabilities.proposalEmail ? [sendProposalEmailTool] : []),
    ...(capabilities.aiOutboundCall ? [triggerLiveOutboundCallTool] : []),
    ...(capabilities.scheduleCall ? [scheduleFollowupCallTool] : []),
  ];
}
