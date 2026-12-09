/** A plain request to talk by phone. The model's judgement must never turn this into a refusal. */
const CALL_REQUEST = /\b(?:let'?s|lets|can we|could we|we can|i(?:'d)? (?:want|like) to|please)\b[^.?!]{0,25}\b(?:talk|speak|call|phone)\b|\bcall me\b|\b(?:talk|speak) (?:over|on) (?:the )?phone\b/i;
const NEGATED = /\b(?:no|not|don'?t|dont|never|can'?t|cant|cannot|won'?t|without|later|rather not)\b/i;

export const asksForACall = (message: string) => CALL_REQUEST.test(message) && !NEGATED.test(message);
