import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';

const VALID_CONVERSATION_ID_RE = /^[a-zA-Z0-9_-]{4,120}$/;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await getSessionUser();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: conversationId } = await params;
  if (!conversationId || !VALID_CONVERSATION_ID_RE.test(conversationId)) {
    return NextResponse.json({ error: 'Invalid conversation ID' }, { status: 400 });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return new NextResponse('API key not configured', { status: 500 });
  }

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversations/${encodeURIComponent(conversationId)}/audio`,
      {
        headers: {
          'xi-api-key': apiKey,
        },
      }
    );

    if (!res.ok) {
      return new NextResponse('Audio recording not found for this conversation.', { status: 404 });
    }

    const audioBuffer = await res.arrayBuffer();

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': `inline; filename="conversation_${conversationId}.mp3"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (error) {
    console.error('Error fetching audio:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
