export {
  CONSTANT_ADVISOR_NAME,
  CONSTANT_ADVISOR_TITLE,
  CONSTANT_ADVISOR_PHONE,
  CONSTANT_ADVISOR_EMAIL,
  getAdvisorEmail,
  isLegacyAdvisorPhone,
  resolveAdvisorContactConfig,
  getEmailHumanApprovalRequired,
  setEmailHumanApprovalRequired,
} from './followUpEmail/advisorConfig';

export {
  extractAuthorEmail,
  extractAuthorName,
  stripTrailingEmailSignature,
  detectIfFollowUpEmailRecommended,
} from './followUpEmail/emailTextHelpers';

export {
  inspectLeadCallAndReachabilityState,
  type LeadCallAndReachabilityState,
} from './followUpEmail/reachabilityState';

export { type PlansScope } from './followUpEmail/emailTemplates';

export {
  generateFollowUpEmailDraft,
  dismissFollowUpEmailDraft,
  generateLeadContextEmailDraft,
} from './followUpEmail/emailDraftGenerator';

export { sendLeadContextEmail } from './followUpEmail/emailDispatch';
