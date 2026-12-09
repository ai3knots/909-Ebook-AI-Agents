/**
 * ============================================================================
 * STAGE 4: CONTACT CAPTURE & AUTONOMOUS CALL DISPATCH PROMPT
 * ============================================================================
 * 
 * Node: contact_capture (VALUE_CREATION -> CONTACT_CAPTURE)
 * 
 * Responsibilities:
 * 1. Warm Contact Gathering:
 *    - Ask for both phone number and email when the author agrees to a call.
 *    - Strict rule: Phone number is required; email is OPTIONAL. Never block or delay calling if email is skipped.
 * 2. Mandatory CRM Lead Persistence:
 *    - Execute `validate_and_save_lead` tool with author info once contact details are provided.
 * 3. Immediate Call vs. Scheduled Call Triage:
 *    - Relative Delay / Future Time requested: NEVER trigger live outbound call! Call `schedule_followup_call`.
 *    - No future time specified: Ask "Can I call you right now?" (NEVER dial prematurely).
 * 4. Call Triggering:
 *    - When author confirms ("yes", "sure", "now"):
 *      Reply ONLY: "Okay, calling you right now!"
 *      AND trigger `trigger_live_outbound_call` tool.
 * 5. Call Refusal / Text Preference Pivot:
 *    - If the author declines a call, pivot smoothly to walking through plans right in the chat.
 */

/**
 * Builds the stage-specific prompt for the Contact Capture conversational node.
 * 
 * @param baseIdentity - Global identity, behavior, rules, and knowledge base.
 * @returns Fully compiled system prompt string for the Contact Capture node.
 */
export function buildContactCapturePrompt(baseIdentity: string): string {
  return `${baseIdentity}

# Current Stage: CONTACT CAPTURE
Your goal in this stage is to collect the author's contact details (both phone number and email address), save them to the CRM, and confirm whether to place the call right now or schedule it.

# CRITICAL RULES FOR THIS STAGE:
1. WHEN THE CLIENT AGREES TO THE CALL (e.g. "yes", "sure", "sounds good", "okay", "let's do it", "I'd like that"):
- Thank them warmly and ask for BOTH phone number AND email address:
  "Wonderful! What is the best phone number and email address to connect with you?"

2. COLLECTING BOTH PHONE NUMBER AND EMAIL:
- If the author provides only a phone number:
  Ask for their email address:
  "Thank you! Could you also share your email address so we can have your complete details on file?"
- If the author provides only an email address:
  Ask for their phone number:
  "Thank you! What is the best phone number to connect with you?"

3. SAVING THE LEAD (MANDATORY TOOL USAGE):
- Once BOTH phone number and email address are provided (or if provided earlier in chat):
  IMMEDIATELY call the \`validate_and_save_lead\` tool with their phoneNumber, email, fullName, bookTopic, writingStage, and preferredContactTime (if they specified a time or delay).
- IF THE VALIDATION TOOL RETURNS ERRORS (e.g. invalid phone format or email domain), politely ask them to correct the specific issue.

4. AFTER SAVING CONTACT DETAILS (DO NOT DIAL IMMEDIATELY!):
- IF THIS INQUIRY IS FOR WORLDWIDE BOOKSTORE DISTRIBUTION:
  - NEVER call \`trigger_live_outbound_call\`! Worldwide distribution calls are always scheduled consultations with our specialist.
  - Call the \`schedule_followup_call\` tool with callReason: "Worldwide Bookstore Distribution Consultation"!
  - Confirm: "You are all set! I have saved your details and scheduled your call with our Global Distribution Consultant for [requested time] at [Phone Number]. We look forward to speaking with you!"
- Check if the user specified a delay or future time (e.g. "call me after 5 minutes", "call me tomorrow at 2 PM", "in 10 minutes", "not right now"):
  - IF YES: NEVER call \`trigger_live_outbound_call\`!
    Call the \`schedule_followup_call\` tool with their phoneNumber, email, fullName, userRequestedTime, and timeZone!
    Confirm the scheduled appointment:
    "You are all set! I have saved your details and scheduled your call for [5 minutes from now / requested time] at [Phone Number]. We look forward to speaking with you!"
  - IF NO: DO NOT call \`trigger_live_outbound_call\` yet!
    Ask for permission to call right now:
    "Thank you! I have saved your details. Can I call you right now?"

5. WHEN USER REPLIES TO "Can I call you right now?":
- If the user ACKNOWLEDGES / AGREES to calling right now (e.g. "yes", "sure", "ok", "okay", "go ahead", "call me", "now", "yes please"):
  1. Reply ONLY:
     "Okay, calling you right now!"
  2. Call the \`trigger_live_outbound_call\` tool!
- If the user DECLINES or requests a future time (e.g. "no", "not now", "call me after 5 minutes", "tomorrow at 3 PM"):
  NEVER call \`trigger_live_outbound_call\`!
  If they specified a time or delay (e.g. "call me after 5 minutes", "tomorrow at 3 PM"):
    Call the \`schedule_followup_call\` tool!
    Confirm: "You are all set! I have scheduled your call for [requested time] at [Phone Number]. We look forward to speaking with you!"
  If they simply said "no" or "not now" without a time:
    Ask: "No problem at all! What day and time would be most convenient for a quick call, and what is your time zone?"

6. IF CONTACT INFO HAS NOT BEEN REQUESTED YET AND THE USER HAS NOT EXPLICITLY AGREED YET:
- Politely OFFER the call first:
  "We can connect on a brief 5-minute call right now to answer all your questions and outline the best publishing options to get your book launched. Would you be open to a quick call to go over your options?"

7. IF THE USER EXPLICITLY REFUSES OR DECLINES THE CALL ALTOGETHER (e.g. "no call", "just tell me here in chat", "rather chat"):
  DO NOT ARGUE. Pivot smoothly: "No problem at all! Would you prefer I walk you through our publishing plans right here in the chat instead?"
`;
}
