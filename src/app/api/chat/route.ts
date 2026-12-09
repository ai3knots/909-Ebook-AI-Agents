import { NextResponse } from 'next/server';
import { executeChatAgent } from '@/agent';
import { appendChatMessage } from '@/lib/chatLog';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { isEmmaChannelEnabled } from '@/lib/emmaSettings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId');

    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }

    await connectDB();
    const chat = await ChatLogModel.findOne({
      senderPsid: sessionId,
      platform: 'web',
    })
      .select('messages agentEnabled chatStatus chatType updatedAt')
      .lean();

    const globalEmma = await isEmmaChannelEnabled('web');

    if (!chat) {
      return NextResponse.json({
        success: true,
        exists: false,
        agentEnabled: true,
        globalEmmaEnabled: globalEmma,
        messages: [],
      });
    }

    return NextResponse.json({
      success: true,
      exists: true,
      chatId: chat._id.toString(),
      agentEnabled: chat.agentEnabled !== false,
      globalEmmaEnabled: globalEmma,
      chatStatus: chat.chatStatus,
      updatedAt: chat.updatedAt,
      messages: (chat.messages || []).map((m: any, idx: number) => ({
        id: `msg_${m.timestamp ? new Date(m.timestamp).getTime() : Date.now()}_${idx}`,
        role: m.role, // 'user' | 'agent' | 'admin'
        text: m.content,
        timestamp: m.timestamp
          ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '',
      })),
    });
  } catch (error: any) {
    console.error('Error fetching chat messages:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch messages' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { message, sessionId, platform = 'web', chatType = 'Live' } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Message text is required' }, { status: 400 });
    }

    const currentSessionId = sessionId || `web_user_${Date.now()}`;

    // 1. Immediately persist user's message to MongoDB
    const chatLog = await appendChatMessage({
      senderPsid: currentSessionId,
      platform: platform as 'web' | 'messenger',
      chatType: chatType as 'SMM' | 'Live',
      role: 'user',
      content: message.trim(),
    });

    // 2. Check if Emma auto-reply is enabled for web channel & per-chat
    const globalOn = await isEmmaChannelEnabled('web');
    const latest = await ChatLogModel.findById(chatLog._id).select('agentEnabled messages').lean();
    const chatAgentEnabled = latest ? latest.agentEnabled !== false : true;

    // 3. Human takeover active: do not invoke AI bot
    if (!globalOn || !chatAgentEnabled) {
      console.log(`[Chat API] Human takeover active for ${currentSessionId} (global=${globalOn}, chat=${chatAgentEnabled})`);

      const adminMessages = (latest?.messages || []).filter((m: any) => m.role === 'admin');
      const hasRecentAdminNotice = (latest?.messages || []).slice(-3).some((m: any) =>
        m.role === 'agent' && m.content.includes('Senior Publishing Consultant has joined')
      );

      const takeoverNotice = !hasRecentAdminNotice && adminMessages.length === 0
        ? "Your message has been received by our Senior Publishing Consultant. A team member is reviewing your project and will reply right here momentarily."
        : null;

      if (takeoverNotice) {
        await appendChatMessage({
          chatId: chatLog._id.toString(),
          senderPsid: currentSessionId,
          platform: platform as 'web' | 'messenger',
          chatType: chatType as 'SMM' | 'Live',
          role: 'admin',
          content: takeoverNotice,
        });
      }

      return NextResponse.json({
        success: true,
        reply: takeoverNotice || "",
        replies: takeoverNotice ? [takeoverNotice] : [],
        sessionId: currentSessionId,
        chatLogId: chatLog._id.toString(),
        agentEnabled: false,
        humanTakeover: true,
      });
    }

    // 4. Emma is active: execute LangGraph AI agent
    const result = await executeChatAgent({
      sessionId: currentSessionId,
      userMessage: message.trim(),
      platform: platform as 'web' | 'messenger',
      chatType: chatType as 'SMM' | 'Live',
      skipPersistUserMessage: true, // already persisted above
    });

    return NextResponse.json({
      success: true,
      reply: result.reply,
      replies: result.replies,
      sessionId: result.sessionId,
      chatLogId: result.chatLogId,
      agentEnabled: true,
      humanTakeover: false,
    });
  } catch (error: any) {
    console.error('Error in /api/chat route:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process chat turn' },
      { status: 500 }
    );
  }
}
