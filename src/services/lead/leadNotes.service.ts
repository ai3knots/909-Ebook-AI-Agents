import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { buildLeadConversationContext } from '@/lib/leadContextBuilder';
import { fail, ok } from '@/lib/shared';

export interface SerializedLeadNote {
  _id: string;
  content: string;
  authorName: string;
  createdAt: string;
}

function serializeNotes(rawNotes: any[]): SerializedLeadNote[] {
  return (rawNotes || []).map((n: any) => ({
    _id: n._id ? n._id.toString() : '',
    content: n.content,
    authorName: n.authorName || 'Consultant',
    createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
  }));
}

async function syncAgentNotesIntoLeadContext(leadId: string, updatedLead: any): Promise<string> {
  const rawNotes = ((updatedLead as any).agentNotes || []) as any[];
  const syncedContext = buildLeadConversationContext({
    existingContext: (updatedLead as any).context,
    agentNotes: rawNotes,
  });
  await Lead.updateOne({ _id: leadId }, { $set: { context: syncedContext } });
  return syncedContext;
}

export async function addHumanNote(
  leadId: string,
  content: string,
  authorName: string = 'Consultant'
) {
  try {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      return fail('Note content cannot be empty.');
    }

    await connectDB();
    const updatedLead = await Lead.findByIdAndUpdate(
      leadId,
      {
        $push: {
          humanNotes: {
            _id: new mongoose.Types.ObjectId(),
            content: trimmed,
            authorName: authorName.trim() || 'Consultant',
            createdAt: new Date(),
          },
        },
      },
      { new: true, strict: false }
    ).lean();

    if (!updatedLead) {
      return fail('Lead not found.');
    }

    return ok({ notes: serializeNotes((updatedLead as any).humanNotes) });
  } catch (error: unknown) {
    console.error('Error adding lead human note:', error);
    return fail(error, 'Failed to add note.');
  }
}

export async function deleteHumanNote(leadId: string, noteId: string) {
  try {
    await connectDB();
    const updatedLead = await Lead.findByIdAndUpdate(
      leadId,
      { $pull: { humanNotes: { _id: noteId } } },
      { new: true, strict: false }
    )
      .select('_id')
      .lean();

    if (!updatedLead) {
      return fail('Lead not found.');
    }

    return ok();
  } catch (error: unknown) {
    console.error('Error deleting lead human note:', error);
    return fail(error, 'Failed to delete note.');
  }
}

export async function addAgentNote(
  leadId: string,
  content: string,
  authorName: string = 'Consultant'
) {
  try {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      return fail('Instruction note cannot be empty.');
    }

    await connectDB();
    const updatedLead = await Lead.findByIdAndUpdate(
      leadId,
      {
        $push: {
          agentNotes: {
            _id: new mongoose.Types.ObjectId(),
            content: trimmed,
            authorName: authorName.trim() || 'Consultant',
            createdAt: new Date(),
          },
        },
      },
      { new: true, strict: false }
    ).lean();

    if (!updatedLead) {
      return fail('Lead not found.');
    }

    const syncedContext = await syncAgentNotesIntoLeadContext(leadId, updatedLead);

    return ok({
      notes: serializeNotes((updatedLead as any).agentNotes),
      syncedContext,
    });
  } catch (error: unknown) {
    console.error('Error adding lead agent note:', error);
    return fail(error, 'Failed to add agent note.');
  }
}

export async function deleteAgentNote(leadId: string, noteId: string) {
  try {
    await connectDB();
    const updatedLead = await Lead.findByIdAndUpdate(
      leadId,
      { $pull: { agentNotes: { _id: noteId } } },
      { new: true, strict: false }
    ).lean();

    if (!updatedLead) {
      return fail('Lead not found.');
    }

    const syncedContext = await syncAgentNotesIntoLeadContext(leadId, updatedLead);
    return ok({ syncedContext });
  } catch (error: unknown) {
    console.error('Error deleting lead agent note:', error);
    return fail(error, 'Failed to delete agent note.');
  }
}
