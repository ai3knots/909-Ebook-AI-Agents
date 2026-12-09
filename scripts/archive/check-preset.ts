import connectDB from "../src/lib/mongodb";
import ChatLogModel from "../src/models/ChatLog";

async function check() {
  await connectDB();
  const chats = await ChatLogModel.find({
    $or: [
      { "messages.attachments": { $exists: true, $not: { $size: 0 } } },
      { "messages.content": /preset/i }
    ]
  }).sort({ updatedAt: -1 }).limit(5).lean();

  console.log("Found chats with attachments:", chats.length);
  for (const ch of chats) {
    console.log("Chat:", ch._id, ch.senderPsid);
    for (const m of ch.messages) {
      if ((m as any).attachments?.length) {
        console.log("  Role:", m.role, "Attachments:", JSON.stringify((m as any).attachments, null, 2));
      }
    }
  }
  process.exit(0);
}
check();

