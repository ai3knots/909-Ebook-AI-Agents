import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { analyzeCallTranscriptIntelligence } from '@/lib/postCallIntelligence';
import { verifyElevenLabsSignature } from './postCallSignature';
import { extractNormalizedPostCallPayload } from './postCall/extractPayload';
import { syncLeadFromPostCall } from './postCall/syncLeadAndCallback';
import {
  dispatchPostCallOutcomeActions,
  syncFollowUpHistoryAndLeadStatus,
  upsertCallLog,
} from './postCall/recordCallAndActions';
import {
  notifyLiveChatOnUnansweredCall,
  preparePostCallContextEmail,
} from './postCall/sideEffects';
import { queueFailedEmailToolCalls } from '@/services/mail/emailToolScan.service';

/**
 * Thin orchestrator for ElevenLabs post-call webhooks:
 * 1. Verify HMAC signature
 * 2. Extract & enrich payload
 * 3. Handle standalone Web Chat OR Voice Call pipeline (Gemini analysis -> Lead sync -> CallLog -> Actions)
 * 4. Run non-blocking post-call side effects in parallel
 */
export async function processPostCallWebhook(request: NextRequest) {
  const startTime = Date.now();
  console.log('🔔 [PostCallWebhook] Incoming ElevenLabs Webhook Request');

  try {
    const rawText = await request.text();
    const signature =
      request.headers.get('elevenlabs-signature') || request.headers.get('ElevenLabs-Signature');
    const secret = process.env.ELEVENLABS_WEBHOOK_SECRET;

    if (secret && !verifyElevenLabsSignature(signature, rawText, secret)) {
      console.warn('❌ [PostCallWebhook] Invalid ElevenLabs Webhook signature received.');
      return NextResponse.json({ error: 'Unauthorized: Invalid Signature' }, { status: 401 });
    }

    const rawBody = JSON.parse(rawText || '{}');
    await connectDB();

    const payload = await extractNormalizedPostCallPayload(rawBody);

    // Standalone Web Chat webhook
    if (payload.isChat) {
      await ChatLogModel.create({
        elevenlabsConversationId: payload.convId,
        chatStatus: payload.finalStatus,
        chatSummary: payload.summaryText,
        chatOutcome: payload.outcome,
        followUpRequired: payload.followUpRequired,
        rawWebhookPayload: payload.details,
      });
      return NextResponse.json({
        success: true,
        lead_id: null,
        conversation_id: payload.convId,
      });
    }

    // Voice Call Intelligence + Lead Sync
    const geminiAnalysis = await analyzeCallTranscriptIntelligence({
      transcriptText: payload.transcriptText,
      summaryText: payload.summaryText,
      durationSecs: payload.durationSecs,
      disconnectionReason: payload.disconnectionReason,
      elevenLabsOutcome: payload.outcome,
      lastCompletedStage: payload.lastCompletedStage,
    });

    const syncResult = await syncLeadFromPostCall(payload, geminiAnalysis);
    let savedCallLogId: string | undefined;

    if (syncResult.lead) {
      const callLogMeta = await upsertCallLog(syncResult.lead, payload);
      savedCallLogId = callLogMeta.savedCallLogId;

      const postCallErrorReason = await syncFollowUpHistoryAndLeadStatus({
        lead: syncResult.lead,
        payload,
        geminiAnalysis,
        callLogMeta,
        preservePendingFollowUpState: syncResult.preservePendingFollowUpState,
      });

      await dispatchPostCallOutcomeActions(
        {
          lead: syncResult.lead,
          payload,
          geminiAnalysis,
          savedCallLogId,
          postCallIsLiveLead: syncResult.postCallIsLiveLead,
          postCallScheduledExplicit: syncResult.postCallScheduledExplicit,
        },
        postCallErrorReason
      );
    } else {
      console.warn('⚠️ [PostCallWebhook] Could not associate CallLog because no lead was found or created.');
    }

    // Run independent non-blocking side effects in parallel
    await Promise.allSettled([
      queueFailedEmailToolCalls(payload.details, payload.convId),
      notifyLiveChatOnUnansweredCall(syncResult.lead, payload),
      preparePostCallContextEmail({
        leadId: syncResult.lead?._id?.toString(),
        resolvedOutcome: syncResult.resolvedOutcome,
        savedCallLogId,
        convId: payload.convId,
      }),
    ]);

    console.log(`⏱️ [PostCallWebhook] Finished processing in ${Date.now() - startTime}ms`);
    return NextResponse.json({
      success: true,
      lead_id: syncResult.lead ? syncResult.lead._id : null,
      conversation_id: payload.convId,
    });
  } catch (error: any) {
    console.error('💥 [PostCallWebhook] Error processing webhook:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: error.message },
      { status: 500 }
    );
  }
}
