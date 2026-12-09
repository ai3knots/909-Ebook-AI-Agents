import { CallScenario, LeadOriginType } from '@/lib/callGreetingBuilder';

export type ServiceTrack = 'ghostwriting' | 'publishing' | 'audiobook' | 'marketing';

export interface ChatToCallContext {
  advisor_name?: string;
  author_name: string;
  author_phone: string;
  author_email: string;
  book_topic: string;
  writing_stage: string;
  service_track?: ServiceTrack;
  chat_summary: string;
  recommended_package: string;
  lead_source: string;
  last_user_message: string;
  full_chat_transcript: string;
  chat_history: string;
  opening_greeting: string;
  chat_pricing_continuity_note?: string;
  discount_given_in_chat?: string;
  quoted_plan_price?: string;
  quoted_plan_name?: string;
  call_scenario?: CallScenario;
  lead_origin_type?: LeadOriginType;
  has_prior_chat?: 'true' | 'false';
  signup_form_message?: string;
  signup_form_name?: string;
  last_completed_stage?: string;
  recent_calls_context?: string;
  objective_note?: string;
}

export interface InitiateChatToCallParams {
  sessionId?: string;
  clientIp?: string;
  leadId?: string;
  phoneNumber?: string;
  fullName?: string;
  email?: string;
  bookTopic?: string;
  writingStage?: string;
  callReason?: string;
  agentId?: string;
  agentPhoneNumberId?: string;
  channel?: 'live' | 'smm';
  triggerSource?: string;
  customDynamicVariables?: Record<string, string>;
  advisorName?: string;
  advisorPersona?: 'emma' | 'alex';
}

export interface AggregateContextOverrides extends Partial<ChatToCallContext> {
  leadId?: string;
  channel?: 'live' | 'smm';
  advisorName?: string;
  advisorPersona?: 'emma' | 'alex';
}

export interface PricingContinuityResult {
  discountGivenInChat: boolean;
  quotedPlanName: string;
  quotedPlanPrice: string;
  chatPricingContinuityNote: string;
  resolvedPackage: string;
  serviceTrack: ServiceTrack;
}
