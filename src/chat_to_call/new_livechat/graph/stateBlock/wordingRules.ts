/** Last block of every turn: scripted lines in the prompts are intent, the reply must sound like a thinking person. */
function askedQuestions(aiMessagesText: string[]): string[] {
  const questions = aiMessagesText.flatMap((t) => t.replace(/\s+/g, ' ').match(/[^.!?]*\?/g) || []);
  return questions.slice(-10).map((q) => `  - ${q.trim().slice(0, 160)}`);
}

export function buildWordingRules(aiMessagesText: string[], stockQuestion?: string, hasLead = false, planExplained = false): string[] {
  const recent = aiMessagesText.slice(-4).map((t) => `  - "${t.replace(/\s+/g, ' ').trim().slice(0, 160)}"`);
  return [
    '\n# [HOW TO WORD THIS REPLY — APPLIES TO EVERY QUOTED QUESTION, HOOK AND BUBBLE ABOVE]',
    '- Quoted lines tell you WHAT to cover, never what to type. Write your own sentence, even where it says "exact", "ONLY ask" or shows a Bubble in quotes.',
    '- First respond to the specific thing the visitor just said, then ask, linked to what they said. One question at most (never two joined with "and"), and keep to the topic the directive names (never swap it for another).\n- "[your own question about ...]" means: write that question yourself. Never output the brackets.',
    '- Keep the topic unmistakable by naming it: your name / genre or what the book is about / pages / editing, cover, formatting / "Amazon only or multiple platforms" / email, phone number.',
    '- Never list plan features you already listed; answer only the new point, especially if they say you already told them.',
    '- NEVER quote a deposit, down payment or installment amount; if asked, say our team confirms payment options once we have their details.',
    '- Never repeat a sentence or opening you already used. Never say "I completely understand".',
    '- Keep word for word only: prices, plan names, deliverables and timelines, the "Atlanta, Georgia" answer, the manuscript onboarding form line, the 7-services list and the 1st-time bot line.',
    ...(stockQuestion
      ? [`- "${stockQuestion}" is stock knowledge-base text. Sending it as written is a failure: ask for that same thing the way you would say it to THIS person, picking up their own words.`]
      : []),
    '- Use plan names exactly as written; never rename them.',
    '- Never invent services or add detail to them: plans include "professional editing" and proofreading, so do not promise developmental or line editing.',
    ...(hasLead ? [] : ['- No email or phone yet: never state an exact plan price or promise a discount or courtesy adjustment, unless a directive above gives you that figure.']),
    ...(planExplained
      ? ['- THE PLAN LIST HAS ALREADY BEEN SENT. Whatever any instruction above says about listing deliverables: answer only the point they asked about in 1 or 2 short sentences. Repeat the full list only if they ask for the full details again.']
      : []),
    ...(askedQuestions(aiMessagesText).length
      ? ['- Questions you have already asked. Never ask any of them again, answered or not:', ...askedQuestions(aiMessagesText)]
      : []),
    ...(recent.length ? ['- Your recent replies (do not reuse their wording):', ...recent] : []),
  ];
}

/** The model still slips into this stock acknowledgement now and then, so it is rewritten before sending. */
export function softenStockAcknowledgement(reply: string): string {
  return reply.replace(/I completely understand(?=[,.!]| -)/gi, 'Understood').replace(/I completely understand/gi, 'I understand');
}
