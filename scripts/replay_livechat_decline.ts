/**
 * Replays scripted visitor messages through the real live-chat evaluator + reply nodes to check the
 * decline handling and wording. Tools are NEVER executed (no lead saves, emails or calls).
 * Usage: npx tsx scripts/replay_livechat_decline.ts [roger|second_no|lead|ghost]
 */
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { loadEnv } from './lib/elevenlabs_api';

const OPENER = 'Hi there! Are you a published author or a first-time author?';
const ROGER = ['First-Time Author', 'Roger', 'its a memoir about my life', 'around 150 pages, need editing and cover', 'amazon to start with', 'not right now', 'time line ?', 'do I keep my royalties?', 'can I see samples of your cover work?', 'ok that plan sounds good to me, what happens next?'];
const SCENARIOS: Record<string, string[]> = {
  roger: ROGER,
  denials_both: ['First-Time Author', 'this is denials', 'autobiography', '200 pages, fully written', 'i need marketing too', 'yes i need editing and cover', 'multiple platforms', 'what is total cost of marketing', '+1 (207) 600-2250'],
  denials: ['First-Time Author', 'this denials', 'autobiography', 'i am still writing it is 200 pages now fully finished', 'i need marketing too', 'yes i need editing and cover', 'what is total cost of marketing', 'I cant', 'lets talk over phone', '+1 (207) 600-2250', 'yes call me right now'],
  liz: ['This is my first time', 'This is Liz', 'My book is a thriller', 'Umm. I am not sure on the exact numbr', 'But i guess maybe around 120-130 pages.', 'Its done', 'multiple platforms', 'What would this plan get me. Hold on. what about editing?', 'oh okay. and what about cover', 'How long is this process', 'How much does all of this cost', 'Tell me about the Nationwide. How much is that', 'I am not ready to give my number just yet', 'How do I submit my manuscript once i decide to sign up with you guys', 'You already told me that. Tell me the cost', 'o i can pay a $100?', 'I see. okay then Ill think about it', 'ok ill visit your website'],
  liz_lead: ['This is my first time', 'This is Liz', 'My book is a thriller', 'around 120 pages', 'its done, multiple platforms', 'How much is the Nationwide?', 'sure, 470-555-0142 and liz.test@example.com'],
  kashif: ['First-Time Author', 'Kashif', 'a motivational book about positive living', 'around 120 pages', 'yes need editing and cover', 'amazon only', 'pricing ?'],
  irshad: ['First-Time Author', 'Irshad', 'I am looking to publishers , what can you offer today', 'actualy I have2 novel ready to publish , Horror vs love , another Money for living vs live for money', '50 page each', 'what want to know more about you and your company , previsodly I faced a scam', 'time line , process and pricing ?', 'world wide', 'okay', 'next'],
  mkt_new: ['Published Author', 'Maya', 'marketing for my already published novel', 'its on Amazon', 'more sales', 'around 1500 dollars', 'what do the plans include?', 'how much is it?', 'sure, maya.test@example.com', 'do you guarantee bestseller or Fox News coverage?', 'is publishing included?'],
  marketing: ['Published Author', 'Maya', 'I need marketing for my published novel on Amazon', 'I want more sales', 'around 2000 dollars', 'not now, lets chat here', 'young adult readers', 'what does the starter bundle include?', 'how long does it run?'],
  sales: ['First-Time Author', 'hi. wanted info on the process and cost', 'My name is Liz', "It's a fully illustrated childrens book.", 'my book is about 28 pages and 18 illustrations', "I am done with the illustrations which honestly was a nightmare haha. I'd like a cover", 'I am hoping to get this published by christmas', 'children n parents of course', 'sure. my number is 470 555 0142', 'yes call me'],
  sales_multi: ['First-Time Author', 'hi. wanted info on the process and cost', 'My name is Liz', "It's a fully illustrated childrens book.", 'my book is about 28 pages and 18 illustrations', "I am done with the illustrations which honestly was a nightmare haha. I'd like a cover", 'I am hoping to get this published by christmas', 'multiple platforms', 'sure. my number is 470 555 0142 and liz.test@example.com', 'how much is it?'],
  sales_amazon: ['First-Time Author', 'hi. wanted info on the process and cost', 'My name is Liz', "It's a fully illustrated childrens book.", 'my book is about 28 pages and 18 illustrations', "I am done with the illustrations which honestly was a nightmare haha. I'd like a cover", 'I am hoping to get this published by christmas', 'amazon only', 'will this be available online?', 'sure, liz.test@example.com'],
  sales_world: ['First-Time Author', 'hi. wanted info on the process and cost', 'My name is Liz', "It's a fully illustrated childrens book.", 'my book is about 28 pages and 18 illustrations', "I am done with the illustrations which honestly was a nightmare haha. I'd like a cover", 'I am hoping to get this published by christmas', 'I want readers worldwide, as many platforms as possible', 'what is the price?', 'ok my number is 470 555 0142'],
  accept: ['First-Time Author', 'Sam', 'a business book', '200 pages, needs editing and cover', 'multiple platforms', 'yes sure, call me', '+1 470 555 0142', 'tomorrow 3pm eastern'],
  second_no: [...ROGER, 'no, i rather not share that', 'how do author copies work?', 'and do you do hardcover?'],
  lead: [...ROGER, 'sure, roger.test@example.com', 'how long does editing take?', 'will I approve the cover?'],
  who_are_you: ['First-Time Author', 'Nina', 'a memoir about growing up on a farm', 'Who are you?'],
  are_you_bot: ['First-Time Author', 'Nina', 'a memoir about growing up on a farm', 'are you a bot?'],
  ghost: ['First-Time Author', 'Dana', 'I want someone to write my life story, I only have notes', 'maybe later, no call now', 'how does the process work?', 'how much does it cost?', 'how many pages will it be?'],
};
const ASK = /\b(e-?mail|phone|number|call|consultation|reach you)\b/i;
const LEAK = /\$(559|699|799|999|1,?099|1,?299|1,?439|1,?499|1,?799|1,?899)\b|\$100\b[^?]*\bdown\b/;

async function main() {
  loadEnv();
  const name = process.argv[2] || 'roger';
  const { evaluateNewLiveStageTransition } = await import('@/chat_to_call/new_livechat/graph/stageEvaluator');
  const nodes: any = await import('@/chat_to_call/new_livechat/graph/stageNodes');
  const runners: Record<string, any> = {
    discovery_pacing: nodes.runDiscoveryPacingStage, ghostwriting: nodes.runGhostwritingStage, audiobook: nodes.runAudiobookStage,
    marketing: nodes.runMarketingStage, children_book: nodes.runChildrenBookStage, package_pitch: nodes.runPackagePitchStage,
    contact_capture: nodes.runContactCaptureStage, objection_handling: nodes.runObjectionHandlingStage, call_scheduling: nodes.runCallSchedulingStage,
  };
  const { analyzeSessionState } = await import('@/chat_to_call/new_livechat/graph/sessionAnalyzer');
  const { detectPriceCard } = await import('@/chat_to_call/new_livechat/graph/contactTiming/priceCard');
  let state: any = { messages: [new AIMessage(OPENER)] as BaseMessage[], conversationStage: 'DISCOVERY_PACING', knownFacts: {}, bookTopicKnown: false, serviceTrack: null };
  console.log(`=== ${name} ===\nALEX: ${OPENER}`);
  for (const text of SCENARIOS[name]) {
    state.messages = [...state.messages, new HumanMessage(text)];
    state = { ...state, ...(await evaluateNewLiveStageTransition(state)) , messages: state.messages };
    const session = analyzeSessionState(state.messages, { llmContactTiming: state.contactTiming, llmServiceTrack: state.serviceTrack, llmKnownFacts: state.knownFacts });
    const move = `${session.contactMove} depth=${session.pendingDepth.join('+') || '-'} unlocked=${session.contactHookUnlocked} card=${detectPriceCard(session, state.messages, state.visitorIntent || 'NORMAL_CONVERSATION') ?? '-'}`;
    const run = runners[nodes.routeToCurrentStage(state)];
    let reply: any = (await run(state)).messages[0];
    const tools: string[] = (reply.tool_calls || []).map((c: any) => c.name);
    if (tools.length) {
      const fake = reply.tool_calls.map((c: any) => new ToolMessage({ tool_call_id: c.id, name: c.name, content: '{"success":true}' }));
      reply = (await run({ ...state, messages: [...state.messages, reply, ...fake] })).messages[0];
    }
    let content: string = typeof reply.content === 'string' ? reply.content : (reply.content || []).map((p: any) => p.text || '').join(' ');
    if (!content.trim()) content = tools.length ? '(tool call only)' : '(empty)';
    state.messages = [...state.messages, new AIMessage(content)];
    const t = state.contactTiming;
    console.log(`\nAUTHOR: ${text}\n  [${state.conversationStage} move=${move} declines=${t?.declineMessages.length ?? '-'} good=${t?.goodMomentToAskAgain ?? '-'}${ASK.test(content) ? ' ASK-WORDS' : ''}${LEAK.test(content) && !/@|d{3}[-s]d{3}/.test(state.messages.filter((m: BaseMessage) => m._getType() === 'human').map((m: BaseMessage) => m.content).join(' ')) ? ' PRICE-LEAK' : ''}${tools.length ? ` tools=${tools}` : ''}]\nALEX: ${content}`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
