import connectDB from "../src/lib/mongodb";
import CallLogModel from "../src/models/CallLog";
import ChatLogModel from "../src/models/ChatLog";
import LeadModel from "../src/models/Lead";

async function check() {
  await connectDB();
  const leads = await LeadModel.find({ $or: [{ email: /turkkk/i }, { firstName: /Sharukh/i }] }).lean();
  console.log("LEADS:", leads.length);
  for (const l of leads) {
    console.log("Lead:", l._id, l.firstName, l.lastName, l.phoneNumber, l.email, l.status, l.callStatus);
  }

  const calls = await CallLogModel.find({ confirmedPhone: /9432094556/ }).sort({ createdAt: -1 }).limit(10).lean();
  console.log("CALLS COUNT:", calls.length);
  for (const c of calls) {
    console.log("CallLog:", c._id, c.callStatus, c.callOutcome, c.createdAt, c.elevenlabsConversationId, "Duration:", c.callDurationSecs, "Summary:", c.callSummary);
  }

  const chats = await ChatLogModel.find({ "messages.content": /Sharukh/i }).sort({ updatedAt: -1 }).limit(2).lean();
  console.log("CHATS COUNT:", chats.length);
  for (const ch of chats) {
    console.log("ChatLog:", ch._id, ch.senderPsid, "ChatOutcome:", ch.chatOutcome);
    for (const m of ch.messages.slice(-10)) {
      console.log(`  [${m.role}] ${m.content}`);
    }
  }

  process.exit(0);
}
check();

