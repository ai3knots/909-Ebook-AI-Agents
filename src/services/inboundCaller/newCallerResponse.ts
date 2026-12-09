import { NextResponse } from 'next/server';
import { EMPTY_BILLING_VARS } from '@/services/billing/billingState.service';

/** Plan prices the agent quotes, by channel. */
export function channelPricingVars(isLive: boolean): Record<string, string> {
  return {
    kickstarter_price: isLive ? '$699' : '$199',
    nationwide_price: isLive ? '$999' : '$399',
    global_price: isLive ? '$1,799' : '$599',
    ballpark_min: isLive ? '$399' : '$199',
    ballpark_pricing: isLive
      ? 'Flexible publishing plans begin from $399 and range up to $2,999 depending on the level of services and scope needed.'
      : 'Flexible publishing plans begin from $199 and go up as per your need.',
    channel: isLive ? 'live' : 'smm',
  };
}

export function receptionGreeting(advisorName: string): string {
  return `Thank you for calling Marketing and Publishing House, this is ${advisorName}. How can I help you with your book project today?`;
}

/** ElevenLabs conversation-initiation response: dynamic variables plus the spoken first message. */
export function initiationResponse(dynamicVariables: Record<string, string>, firstMessage: string): NextResponse {
  return NextResponse.json({
    dynamic_variables: dynamicVariables,
    conversation_config_override: { agent: { first_message: firstMessage } },
  });
}

/** Clean reception for a caller we have no record of (also the safe answer when the lookup itself fails). */
export function buildNewCallerResponse(isLive: boolean, advisorName: string, callerPhone: string): NextResponse {
  const greeting = receptionGreeting(advisorName);
  return initiationResponse(
    {
      found: 'false',
      call_direction: 'inbound',
      advisor_name: advisorName,
      author_name: 'there',
      author_phone: callerPhone || '',
      author_email: 'Not provided',
      book_topic: 'your book project',
      writing_stage: 'Not yet shared',
      recommended_package: '',
      last_user_message: '',
      chat_summary: 'New inbound caller — no previous chat session found.',
      full_chat_transcript: 'No prior chat log recorded.',
      chat_history: 'No prior chat log recorded.',
      opening_greeting: greeting,
      chat_pricing_continuity_note: isLive
        ? 'New inbound caller. Present standard Live Chat rates only after discovery & qualification: Kickstarter $699, Nationwide $999, Global $1,799.'
        : 'Standard SMM rates apply.',
      discount_given_in_chat: 'false',
      quoted_plan_price: '',
      quoted_plan_name: '',
      company: 'Marketing And Publishing House LLC',
      last_completed_stage: 'no_interaction',
      last_outcome: 'no_interaction',
      last_summary: 'Brand-new inbound caller.',
      context: 'New inbound phone inquiry. Welcome the caller warmly and learn about their book project.',
      recent_calls_context: 'No past calls found.',
      ...channelPricingVars(isLive),
      ...EMPTY_BILLING_VARS,
      billing_entry: 'none',
    },
    greeting
  );
}
