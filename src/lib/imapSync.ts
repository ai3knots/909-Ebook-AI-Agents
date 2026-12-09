import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import fs from 'fs';
import path from 'path';
import connectDB from '@/lib/mongodb';
import { getImapConfig } from '@/lib/emailConfig';
import EmailMessage, { IEmailMessage } from '@/models/EmailMessage';
import Lead from '@/models/Lead';

interface SyncResult {
  success: boolean;
  syncedCount: number;
  newCount: number;
  matchedLeadsCount: number;
  error?: string;
}

/**
 * Escapes regex special characters
 */
function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

/**
 * Strips 'Re:', 'Fwd:' and extra whitespace from an email subject
 */
export function normalizeEmailSubject(subject: string): string {
  return subject.replace(/^(\s*(re|fwd|fw):\s*)+/i, '').trim();
}

/**
 * Connects to IMAP and synchronizes incoming emails to MongoDB
 */
export async function syncIncomingEmails(options?: {
  maxMessages?: number;
  folder?: string;
}): Promise<SyncResult> {
  await connectDB();

  const config = getImapConfig();
  if (!config.user || !config.pass) {
    return {
      success: false,
      syncedCount: 0,
      newCount: 0,
      matchedLeadsCount: 0,
      error: 'IMAP credentials (IMAP_USER / APP_PASSWORD) are not configured.',
    };
  }

  const folderName = options?.folder || 'INBOX';
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    logger: false,
  });

  let syncedCount = 0;
  let newCount = 0;
  let matchedLeadsCount = 0;

  try {
    await client.connect();
    const lock = await client.getMailboxLock(folderName);

    try {
      const mailbox = client.mailbox;
      if (!mailbox || mailbox.exists === 0) {
        return {
          success: true,
          syncedCount: 0,
          newCount: 0,
          matchedLeadsCount: 0,
        };
      }

      // Determine fetch range
      // Find highest imapUid in DB
      const latestKnownMsg = await EmailMessage.findOne({
        imapUid: { $exists: true, $ne: null },
      })
        .sort({ imapUid: -1 })
        .select('imapUid')
        .lean();

      let fetchRange = '1:*';
      if (latestKnownMsg?.imapUid) {
        // Fetch from next UID onwards, or recent 50 if UID sequence has wrapped/reset
        if (latestKnownMsg.imapUid < mailbox.uidNext) {
          fetchRange = `${latestKnownMsg.imapUid + 1}:*`;
        }
      }

      // If range is empty (already at latest UID), exit early
      if (
        latestKnownMsg?.imapUid &&
        mailbox.uidNext &&
        latestKnownMsg.imapUid >= mailbox.uidNext - 1
      ) {
        return {
          success: true,
          syncedCount: 0,
          newCount: 0,
          matchedLeadsCount: 0,
        };
      }

      // Fetch messages with UID, flags, envelope, and raw RFC-822 source
      const messagesStream = client.fetch(fetchRange, {
        uid: true,
        flags: true,
        envelope: true,
        source: true,
      });

      for await (const msg of messagesStream) {
        syncedCount++;

        const envelope = msg.envelope;
        if (!envelope) continue;

        const uid = msg.uid;
        const rawMessageId = envelope.messageId?.trim() || `<uid-${uid}-${config.user}>`;

        // Check if message is already in DB
        const existing = await EmailMessage.findOne({
          $or: [{ messageId: rawMessageId }, { imapUid: uid }],
        });

        if (existing) {
          // If flags changed (e.g. marked read on server), update read status
          const isSeen = msg.flags?.has('\\Seen');
          if (isSeen && existing.status === 'unread') {
            existing.status = 'read';
            await existing.save();
          }
          continue;
        }

        // Parse RFC-822 body source & attachments
        let textBody = '';
        let htmlBody = '';
        const savedAttachments: Array<{
          filename: string;
          contentType: string;
          size: number;
          url: string;
          localPath?: string;
          contentDisposition?: string;
          cid?: string;
        }> = [];

        if (msg.source) {
          try {
            const parsed = await simpleParser(msg.source);
            textBody = parsed.text || '';
            htmlBody = parsed.html || '';

            if (parsed.attachments && parsed.attachments.length > 0) {
              const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'email-attachments');
              if (!fs.existsSync(uploadsDir)) {
                fs.mkdirSync(uploadsDir, { recursive: true });
              }

              for (const att of parsed.attachments) {
                try {
                  const rawExt = path.extname(att.filename || '').toLowerCase() || '.bin';
                  const cleanBase =
                    path
                      .basename(att.filename || 'attachment', rawExt)
                      .replace(/[^a-zA-Z0-9_-]/g, '_')
                      .substring(0, 40) || 'attachment';
                  const uniqueFileName = `in_${cleanBase}_${Date.now()}_${Math.random()
                    .toString(36)
                    .substring(2, 6)}${rawExt}`;
                  const filePath = path.join(uploadsDir, uniqueFileName);

                  if (att.content && Buffer.isBuffer(att.content)) {
                    await fs.promises.writeFile(filePath, att.content);
                    const relUrl = `/api/uploads/email-attachments/${uniqueFileName}`;
                    savedAttachments.push({
                      filename: att.filename || uniqueFileName,
                      contentType: att.contentType || 'application/octet-stream',
                      size: att.size || att.content.length,
                      url: relUrl,
                      localPath: filePath,
                      contentDisposition: att.contentDisposition || 'attachment',
                      cid: att.cid,
                    });
                  }
                } catch (attErr) {
                  console.error('[IMAP Sync] Error saving attachment:', attErr);
                }
              }
            }
          } catch (parseErr) {
            console.error('[IMAP Sync] Error parsing email body source:', parseErr);
          }
        }

        const snippet = textBody
          ? textBody.replace(/\s+/g, ' ').trim().substring(0, 180)
          : (envelope.subject || '').substring(0, 180);

        const fromAddress = envelope.from?.[0]?.address?.toLowerCase().trim() || '';
        const fromName = envelope.from?.[0]?.name || fromAddress;

        const toList = (envelope.to || []).map((t) => ({
          name: t.name || '',
          address: (t.address || '').toLowerCase().trim(),
        }));

        const ccList = (envelope.cc || []).map((c) => ({
          name: c.name || '',
          address: (c.address || '').toLowerCase().trim(),
        }));

        // 1. Thread matching
        let threadId = rawMessageId;
        const inReplyTo = envelope.inReplyTo?.trim();
        const referencesRaw = (envelope as any).references;
        const references: string[] = Array.isArray(referencesRaw)
          ? referencesRaw.map((r: any) => String(r).trim())
          : typeof referencesRaw === 'string'
          ? [referencesRaw.trim()]
          : [];

        if (inReplyTo) {
          const parentMsg = await EmailMessage.findOne({
            $or: [{ messageId: inReplyTo }, { references: inReplyTo }],
          });
          if (parentMsg?.threadId) {
            threadId = parentMsg.threadId;
          }
        }

        // 2. Author Lead matching
        let matchedLead: any = null;
        if (fromAddress && fromAddress.includes('@')) {
          matchedLead = await Lead.findOne({
            email: new RegExp(`^${escapeRegex(fromAddress)}$`, 'i'),
          });
        }

        // If no inReplyTo but matched a lead, check if there's an existing thread with this lead
        if (threadId === rawMessageId && matchedLead) {
          const latestLeadEmail = await EmailMessage.findOne({
            leadId: matchedLead._id,
          }).sort({ sentAt: -1 });

          if (latestLeadEmail?.threadId) {
            const normalizedCurr = normalizeEmailSubject(envelope.subject || '');
            const normalizedPrev = normalizeEmailSubject(latestLeadEmail.subject || '');
            if (
              normalizedCurr &&
              normalizedPrev &&
              (normalizedCurr.toLowerCase().includes(normalizedPrev.toLowerCase()) ||
                normalizedPrev.toLowerCase().includes(normalizedCurr.toLowerCase()))
            ) {
              threadId = latestLeadEmail.threadId;
            }
          }
        }

        const isSeen = msg.flags?.has('\\Seen');
        const emailDoc = await EmailMessage.create({
          messageId: rawMessageId,
          threadId,
          inReplyTo: inReplyTo || undefined,
          references: references.length ? references : undefined,
          leadId: matchedLead?._id,
          direction: 'inbound',
          status: isSeen ? 'read' : 'unread',
          from: { name: fromName, address: fromAddress },
          to: toList,
          cc: ccList,
          replyTo: envelope.replyTo?.[0]?.address || fromAddress,
          subject: envelope.subject || '(No Subject)',
          textBody,
          htmlBody,
          snippet,
          attachments: savedAttachments,
          sentBy: 'client_reply',
          imapUid: uid,
          imapSeq: msg.seq,
          sentAt: envelope.date || new Date(),
          receivedAt: new Date(),
        });

        newCount++;

        // 3. Update matched Lead
        if (matchedLead) {
          matchedLeadsCount++;
          const now = new Date();
          const authorFullName =
            `${matchedLead.firstName || ''} ${matchedLead.lastName || ''}`.trim() || 'Author';

          await Lead.updateOne(
            { _id: matchedLead._id },
            {
              $set: {
                lastEmailReceivedAt: now,
                lastEmailSubject: envelope.subject || '(No Subject)',
              },
              $push: {
                emailHistory: {
                  recipientEmail: fromAddress,
                  recipientName: authorFullName,
                  subject: envelope.subject || '(No Subject)',
                  body: textBody || snippet,
                  advisorEmail: config.user,
                  scenario: 'client_reply' as any,
                  sentBy: 'client_reply' as any,
                  messageId: rawMessageId,
                  attachments: savedAttachments,
                  direction: 'inbound',
                  sentAt: envelope.date || now,
                },
              },
            }
          );
        }
      }
    } finally {
      lock.release();
    }

    await client.logout();

    return {
      success: true,
      syncedCount,
      newCount,
      matchedLeadsCount,
    };
  } catch (error: any) {
    try {
      await client.logout();
    } catch {}
    console.error('[IMAP Sync Error]', error);
    return {
      success: false,
      syncedCount,
      newCount,
      matchedLeadsCount,
      error: error.message || 'IMAP sync failed.',
    };
  }
}
