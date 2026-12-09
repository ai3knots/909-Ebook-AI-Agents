import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import CallLogModel from '@/models/CallLog';
import LeadModel from '@/models/Lead';
import { inngest } from '@/inngest/client';
import { markPendingFollowUpsCancelled } from '@/lib/followUpHistory';
import { fail, getErrorMessage } from '@/lib/shared';

export async function deleteLiveChatSessions(payload: {
  chatIds: string[];
  alsoDeleteLinkedLeadsAndCalls?: boolean;
}) {
  try {
    const validIds = (payload.chatIds || []).filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      return { success: false, deletedChats: 0, deletedLeads: 0, deletedCalls: 0, error: 'No valid chat IDs selected.' };
    }

    await connectDB();
    let deletedLeads = 0;
    let deletedCalls = 0;

    if (payload.alsoDeleteLinkedLeadsAndCalls) {
      const chatsWithLeads = await ChatLogModel.find({ _id: { $in: validIds } }).select('leadId').lean();
      const leadIds = Array.from(
        new Set(
          chatsWithLeads
            .map((c: any) => (c.leadId ? c.leadId.toString() : ''))
            .filter((id) => mongoose.Types.ObjectId.isValid(id))
        )
      );

      if (leadIds.length > 0) {
        const [callRes, leadRes] = await Promise.all([
          CallLogModel.deleteMany({ leadId: { $in: leadIds } }),
          LeadModel.deleteMany({ _id: { $in: leadIds } }),
        ]);
        deletedCalls = callRes.deletedCount || 0;
        deletedLeads = leadRes.deletedCount || 0;
      }
    }

    const chatRes = await ChatLogModel.deleteMany({ _id: { $in: validIds } });
    return { success: true, deletedChats: chatRes.deletedCount || 0, deletedLeads, deletedCalls };
  } catch (error: unknown) {
    console.error('[NewLiveChatHub] Error deleting chat sessions:', error);
    return {
      success: false,
      deletedChats: 0,
      deletedLeads: 0,
      deletedCalls: 0,
      error: getErrorMessage(error, 'Failed to delete selected chat sessions'),
    };
  }
}

export async function deleteLiveChatCalls(payload: {
  callLogIds?: string[];
  scheduledLeadIdsToClear?: string[];
}) {
  try {
    await connectDB();
    const validCallIds = (payload.callLogIds || []).filter((id) => mongoose.Types.ObjectId.isValid(id));
    const validScheduledLeadIds = (payload.scheduledLeadIdsToClear || []).filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );

    let deletedCalls = 0;
    let clearedSchedules = 0;

    if (validCallIds.length > 0) {
      const res = await CallLogModel.deleteMany({ _id: { $in: validCallIds } });
      deletedCalls = res.deletedCount || 0;
    }

    if (validScheduledLeadIds.length > 0) {
      const upd = await LeadModel.updateMany(
        { _id: { $in: validScheduledLeadIds } },
        {
          $unset: { preferredCallbackTime: '', activeScheduleToken: '', callDelayMinutes: '' },
          $set: { status: 'new', callStatus: 'pending', followUpStatus: 'none' },
        }
      );
      clearedSchedules = upd.modifiedCount || 0;

      await Promise.all(
        validScheduledLeadIds.map(async (leadId) => {
          await markPendingFollowUpsCancelled(leadId, 'Cleared in bulk from Live Chat Hub');
          return inngest.send({ name: 'calls/cancel-scheduled', data: { leadId } }).catch(() => {});
        })
      );
    }

    return { success: true, deletedCalls, clearedSchedules };
  } catch (error: unknown) {
    console.error('[NewLiveChatHub] Error deleting call records:', error);
    return {
      success: false,
      deletedCalls: 0,
      clearedSchedules: 0,
      error: getErrorMessage(error, 'Failed to delete selected call records'),
    };
  }
}

export async function cancelScheduledLeadCall(leadId: string) {
  try {
    if (!leadId || !mongoose.Types.ObjectId.isValid(leadId)) {
      return { success: false, error: 'Invalid lead ID.' };
    }

    await connectDB();
    await LeadModel.updateOne(
      { _id: leadId },
      {
        $unset: { preferredCallbackTime: '', activeScheduleToken: '', callDelayMinutes: '' },
        $set: { status: 'new', callStatus: 'cancelled', followUpStatus: 'cancelled' },
      }
    );

    await markPendingFollowUpsCancelled(leadId, 'Cancelled from Live Chat Hub');
    await inngest
      .send({ name: 'calls/cancel-scheduled', data: { leadId } })
      .catch((err) => console.warn('Could not dispatch cancel to Inngest:', err.message));

    return { success: true };
  } catch (error: unknown) {
    console.error('[NewLiveChatHub] Error canceling scheduled call:', error);
    return fail(error, 'Failed to cancel scheduled call');
  }
}

export async function deleteLiveChatLeads(payload: {
  leadIds: string[];
  alsoDeleteChatsAndCalls?: boolean;
}) {
  try {
    const validLeadIds = (payload.leadIds || []).filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validLeadIds.length === 0) {
      return { success: false, deletedLeads: 0, deletedChats: 0, deletedCalls: 0, error: 'No valid lead IDs selected.' };
    }

    await connectDB();
    const [callRes, chatOpRes, leadRes] = await Promise.all([
      CallLogModel.deleteMany({ leadId: { $in: validLeadIds } }),
      payload.alsoDeleteChatsAndCalls
        ? ChatLogModel.deleteMany({ leadId: { $in: validLeadIds } })
        : ChatLogModel.updateMany({ leadId: { $in: validLeadIds } }, { $unset: { leadId: '' } }),
      LeadModel.deleteMany({ _id: { $in: validLeadIds } }),
    ]);

    return {
      success: true,
      deletedLeads: leadRes.deletedCount || 0,
      deletedChats: payload.alsoDeleteChatsAndCalls ? (chatOpRes as any).deletedCount || 0 : 0,
      deletedCalls: callRes.deletedCount || 0,
    };
  } catch (error: unknown) {
    console.error('[NewLiveChatHub] Error deleting live chat leads:', error);
    return {
      success: false,
      deletedLeads: 0,
      deletedChats: 0,
      deletedCalls: 0,
      error: getErrorMessage(error, 'Failed to delete selected leads'),
    };
  }
}
