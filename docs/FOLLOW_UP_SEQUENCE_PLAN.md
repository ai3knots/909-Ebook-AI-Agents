# Dynamic follow-up sequences (pre- and post-interaction)

## Problem
Follow-up nudges are fixed in code: 3 opening steps (`firstMessage`, `secondMessage`, `thirdMessage`) plus ONE
post-interaction check-in text. Wanting a 4th nudge ("Are we connected?" -> "Looks like you are multitasking,
can I have your email and phone?") needs a code change every time. The runtime config is also one global
`AppSetting` (`new_live_chat_runtime_config`), so Studio and MPH share the same sequence.

## Wanted behaviour (Studio defaults)
Pre-interaction (visitor has not replied):
1. 0s    "Hi, this is {advisorName}, Sr. Publishing Consultant, here to assist you. How are you doing today?"
2. +6s   "Are you looking to get your book published?"
3. +10s  "Are we connected?"
4. +20s  "It looks like you are multitasking. Can I have your email and phone number so we can get connected?"
Post-interaction (visitor replied, then goes silent):
1. 20s of silence -> "Are we connected?"
2. +20s           -> contact ask (same multitasking line)
Delays and texts below are proposals: the user confirms the exact numbers.

## Design
### 1. Data model (`src/lib/liveChatSequenceConfig.ts`)
```ts
interface FollowUpStep { id: string; enabled: boolean; delaySeconds: number; text: string;
  options: string[]; kind: 'message' | 'contact_ask'; }
interface LiveChatSequenceConfig {
  preInteraction: FollowUpStep[];   // first item = the opening bubble
  postInteraction: FollowUpStep[];
  maxSilenceCheckIns: number;
  interactedDelaySeconds: number;   // existing, unchanged
}
```
- Max 6 steps per list, text 1-300 chars, delay 0-600s (same clamps as today).
- `normalizeLiveChatSequenceConfig` migrates the old shape: `first/second/thirdMessage` -> `preInteraction`,
  `postInteractionCheckInText` + `postInteractionInactivitySeconds` -> one `postInteraction` step.
  Old saved documents keep working with no DB migration.
- `kind: 'contact_ask'` steps are skipped when the lead already has a phone or email.

### 2. Storage (decided: no per-brand key)
This project is the Studio fork with its own production DB, so the one setting
`new_live_chat_runtime_config.liveChatSequenceConfig` is Studio's. Per-brand keys were dropped.
Saved through `saveLiveChatSequenceAction` -> `services/liveChat/sequenceConfig.service.ts`, which writes only
the sequence (model, voice agent and phone settings are left alone).

### 3. Widget engine (`useInactivityEscalation.ts`)
- Replace the fixed phases (`awaiting_msg2/msg3/checkin`) with one index-driven sequencer:
  `runList(list, startIndex)`; the delay of step N is counted from the previous bubble (pre) or from
  the last visitor/bot message (post, step 1) and from the previous nudge (post, later steps).
- Keep today's rules: pause while the visitor types, stop when they reply, stop when suppressed (human takeover),
  typing indicator before each bubble.
- A visitor reply resets the post list to step 0. Cap = `maxSilenceCheckIns`.
- File is already 271 lines: split into `followUpSequencer.ts` (pure timing/state, unit-testable) and the hook.

### 4. Server (`eventHandlers.ts` + `liveChatCheckInRules.ts`)
- `inactivity_check` events carry `stepId` and `list`. Dedupe/cap by `stepId` stored on the message, not by
  exact text match (today editing the text mid-chat would break the cap).
- `isIdleMessageBlocked` uses the same cap logic.

### 5. Settings UI (`StaticMessagesAndDelaySettingsCard.tsx`, already 504 lines)
- Extract a `FollowUpStepsEditor` component (repeater): add, remove, reorder, enable toggle, delay, text,
  options, kind. Used twice (Pre / Post).
- Live timeline preview ("0s, 6s, 16s, 36s") and a `{advisorName}` token hint.
- Brand tabs (MPH / Studio) following the active workspace brand; "Reset to brand defaults" button.
- Save goes through the existing action in `newLiveChatHub.actions.ts` (thin wrapper -> service).

### 6. Tests / verification
- Unit tests: normalizer migration (old shape -> new), sequencer timing with fake timers, cap + dedupe by id.
- Browser run on `preview.html`: reply, stay silent 20s, see "Are we connected?", then the contact ask.
- MPH regression: old saved config renders the same 3 opening steps and 1 check-in.

## Phases
1. Data model + normalizer + migration + unit tests (no behaviour change).
2. Per-brand storage + Studio defaults.
3. Sequencer rewrite + server dedupe by id.
4. Settings repeater UI.
5. Deploy, then verify on `preview.html`.

## Status (2026-12-10)
Implemented: data model + migration, list-driven widget hook, server gate by message id (`mid`),
contact-ask skip when the chat has a lead, editor card, and the dashboard page `/chat-follow-ups`
(outside `/new-live-chat`, which proxy.ts leaves public). Decisions: delays as proposed; a contact ask is sent
once per series; the shared card serves MPH's settings page too.

## Open questions for the user (answered)
- Confirm delays (proposed: pre +6s, +10s, +20s; post 20s, +20s).
- Should the contact ask repeat if ignored, or stop after one?
- Should MPH get the same editor now, or Studio only first?
