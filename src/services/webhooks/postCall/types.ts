import { PostCallIntelligenceResult } from '@/lib/postCallIntelligence';

export interface NormalizedPostCallPayload {
  rawBody: Record<string, any>;
  convId?: string;
  details: Record<string, any>;
  phoneNumber: string;
  last10: string;
  outcome: string;
  lastCompletedStage: string | null;
  oneLineSummary: string | null;
  authorName: string | null;
  bookTopic: string | null;
  writingStage: string | null;
  servicesDiscussed: string | null;
  followUpContext: string | null;
  confirmedEmail: string | null;
  preferredCallbackTime: string | null;
  followUpRequired: boolean;
  status: string;
  isFailed: boolean;
  durationSecs: number;
  finalStatus: 'failed' | 'completed';
  summaryText: string;
  transcriptText: string;
  disconnectionReason: string;
  isVoicemailOrUnanswered: boolean;
  dynamicVariables: Record<string, any>;
  isChat: boolean;
  isLiveInboundOrAgent: boolean;
}

export interface EffectiveLeadFields {
  authorName: string | null;
  bookTopic: string | null;
  writingStage: string | null;
  email: string | null;
  aiIntelligenceNote: string | null;
}

export interface LeadSyncResult {
  lead: any | null;
  preservePendingFollowUpState: boolean;
  postCallIsLiveLead: boolean;
  postCallScheduledExplicit: boolean;
  resolvedOutcome: string;
}

export interface CallLogUpsertResult {
  savedCallLogId: string;
  existingScheduleToken?: string;
}

export interface PostCallOutcomeContext {
  lead: any;
  payload: NormalizedPostCallPayload;
  geminiAnalysis: PostCallIntelligenceResult | null;
  savedCallLogId: string;
  postCallIsLiveLead: boolean;
  postCallScheduledExplicit: boolean;
}
