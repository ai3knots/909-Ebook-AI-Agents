import { NextResponse } from 'next/server';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { getSessionUser } from '@/lib/auth';
import { getActiveBrand } from '@/lib/activeBrand';
import { DEFAULT_BRAND, type BrandKey } from '@/lib/brands';
import { getSessionBrandCached } from '@/services/liveChat/sessionBrandLookup.service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const scopedSessionId = (searchParams.get('sessionId') || '').trim();

  // Security: unscoped admin firehose stream requires a valid CRM admin session.
  // Visitor widgets passing ?sessionId= remain public and receive only stripped remote commands/messages for their own session.
  let workspaceBrand: BrandKey | null = null;
  if (!scopedSessionId) {
    const admin = await getSessionUser();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // Admin dashboards only receive events of the workspace they are viewing.
    workspaceBrand = await getActiveBrand();
  }
  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  let isClosed = false;

  const cleanup = () => {
    if (isClosed) return;
    isClosed = true;
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  const stream = new ReadableStream({
    start(controller) {
      try {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: 'CONNECTED',
              timestamp: new Date().toISOString(),
            })}\n\n`
          )
        );
      } catch {
        cleanup();
        return;
      }

      let adminQueue: Promise<void> = Promise.resolve();
      const forwardIfWorkspaceBrand = async (event: { sessionId: string }) => {
        if (workspaceBrand && !(await isEventInWorkspace(event.sessionId, workspaceBrand))) return;
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          cleanup();
        }
      };

      unsubscribe = visitorRealtimeBus.subscribe((event) => {
        if (isClosed) return;
        // Security & scoping: visitor widgets passing ?sessionId= ONLY receive remote open commands
        // or outbound admin/agent message notifications for their own session (without DB/PII payload).
        if (scopedSessionId) {
          if (event.sessionId !== scopedSessionId) return;
          const isRemoteOpen = event.type === 'ADMIN_OPEN_WIDGET';
          const isOutboundMessage =
            event.type === 'CHAT_MESSAGE_ADDED' &&
            (event.latestRole === 'admin' || event.latestRole === 'agent');
          if (!isRemoteOpen && !isOutboundMessage) {
            return;
          }
          try {
            const safeVisitorEvent = {
              type: event.type,
              sessionId: event.sessionId,
              commandId: event.commandId,
              latestRole: event.latestRole,
              latestMessageText: event.latestMessageText,
              timestamp: event.timestamp,
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(safeVisitorEvent)}\n\n`));
          } catch {
            cleanup();
          }
          return;
        }
        // Chained so events keep their order even when a session's brand must be looked up.
        adminQueue = adminQueue.then(() => forwardIfWorkspaceBrand(event));
      });

      keepAliveTimer = setInterval(() => {
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(`: keepalive ${Date.now()}\n\n`));
        } catch {
          cleanup();
        }
      }, 20000);

      request.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}


/**
 * True when a session's events belong on this workspace's dashboard. Sessions with no chat on
 * record yet count as the default brand (MPH), which is how the dashboard behaved before.
 */
async function isEventInWorkspace(sessionId: string, workspace: BrandKey): Promise<boolean> {
  try {
    const sessionBrand = await getSessionBrandCached(sessionId);
    return (sessionBrand ?? DEFAULT_BRAND) === workspace;
  } catch {
    return workspace === DEFAULT_BRAND;
  }
}
