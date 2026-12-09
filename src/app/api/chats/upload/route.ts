import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { corsOptionsResponse, createDynamicOriginCorsHeaders } from '@/lib/api/cors';
import { getErrorMessage } from '@/lib/shared';

export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.webm', '.opus', '.flac']);
const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);
const ALLOWED_DOC_EXTS = new Set(['.pdf', '.txt', '.md', '.doc', '.docx', '.rtf']);

export async function OPTIONS(req: NextRequest) {
  return corsOptionsResponse(createDynamicOriginCorsHeaders(req, { methods: 'POST, OPTIONS' }), 200);
}

export async function POST(req: NextRequest) {
  const corsHeaders = createDynamicOriginCorsHeaders(req, { methods: 'POST, OPTIONS' });
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400, headers: corsHeaders });
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { success: false, error: 'File must be between 1 byte and 15 MB.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const rawExt = path.extname(file.name || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();

    const isAllowedImage =
      ALLOWED_IMAGE_EXTS.has(rawExt) ||
      (!rawExt && /^image\/(jpeg|jpg|png|gif|webp)$/.test(mime));
    const isAllowedAudio =
      ALLOWED_AUDIO_EXTS.has(rawExt) ||
      (!rawExt && /^audio\//.test(mime));
    const isAllowedVideo =
      ALLOWED_VIDEO_EXTS.has(rawExt) ||
      (!rawExt && /^video\/(mp4|quicktime|webm)$/.test(mime));
    const isAllowedDoc =
      ALLOWED_DOC_EXTS.has(rawExt) ||
      (!rawExt && (mime === 'application/pdf' || mime === 'text/plain'));

    if (!isAllowedImage && !isAllowedAudio && !isAllowedVideo && !isAllowedDoc) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, PDF, DOC, DOCX, TXT, MP3, WAV, MP4.',
        },
        { status: 400, headers: corsHeaders }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Ensure uploads directory exists (non-blocking)
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'chat-attachments');
    await fs.promises.mkdir(uploadsDir, { recursive: true });

    const defaultExt = isAllowedImage
      ? '.jpg'
      : isAllowedAudio
      ? (file.name.endsWith('.webm') ? '.webm' : '.mp3')
      : isAllowedVideo
      ? '.mp4'
      : '.pdf';
    const ext = rawExt || defaultExt;
    const cleanBase = path.basename(file.name || 'upload', ext).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 40) || 'upload';
    const uniqueFileName = `${cleanBase}_${Date.now()}${ext}`;
    const filePath = path.join(uploadsDir, uniqueFileName);

    await fs.promises.writeFile(filePath, buffer);

    const relativeUrl = `/api/uploads/chat-attachments/${uniqueFileName}`;
    
    // Resolve absolute URL for external delivery (Meta Graph API requires public http/https URL)
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000';
    const proto = req.headers.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || `${proto}://${host}`;
    const absoluteUrl = `${appUrl.replace(/\/$/, '')}${relativeUrl}`;

    const attachmentType: 'image' | 'audio' | 'video' | 'file' = isAllowedImage
      ? 'image'
      : isAllowedAudio
      ? 'audio'
      : isAllowedVideo
      ? 'video'
      : 'file';

    return NextResponse.json(
      {
        success: true,
        url: relativeUrl,
        absoluteUrl,
        name: file.name,
        type: attachmentType,
        size: file.size,
      },
      { headers: corsHeaders }
    );
  } catch (error: unknown) {
    console.error('Error handling chat attachment upload:', error);
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Failed to upload attachment') },
      { status: 500, headers: corsHeaders }
    );
  }
}
