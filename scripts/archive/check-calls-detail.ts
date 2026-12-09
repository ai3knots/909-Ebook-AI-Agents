import connectDB from "../src/lib/mongodb";
import CallLogModel from "../src/models/CallLog";

async function check() {
  await connectDB();
  const c1 = await CallLogModel.findById("6af62c0fda7f6a165142171c").lean();
  console.log("CALL 1:", JSON.stringify({
    id: c1?._id,
    createdAt: c1?.createdAt,
    sessionId: c1?.sessionId,
    status: c1?.callStatus,
    summary: c1?.callSummary,
    rawWebhookPayload: c1?.rawWebhookPayload
  }, null, 2));

  const c2 = await CallLogModel.findById("6af62c1bda7f6a1651421759").lean();
  console.log("CALL 2:", JSON.stringify({
    id: c2?._id,
    createdAt: c2?.createdAt,
    sessionId: c2?.sessionId,
    status: c2?.callStatus,
    outcome: c2?.callOutcome,
    summary: c2?.callSummary,
    rawWebhookPayload: c2?.rawWebhookPayload
  }, null, 2));
  process.exit(0);
}
check();

