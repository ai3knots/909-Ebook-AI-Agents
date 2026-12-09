import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { corsOptionsResponse, createDynamicOriginCorsHeaders } from '@/lib/api/cors';
import { getErrorMessage } from '@/lib/shared';

export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EMAIL_ATTACHMENT_EXTS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.csv',
  '.rtf',
  '.md',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
  '.mp4',
  '.mov',
  '.zip',
]);

export async function OPTIONS(req: NextRequest) {
  return corsOptionsResponse(createDynamicOriginCorsHeaders(req, { methods: 'POST, OPTIONS' }), 200);
}

export async function POST(req: NextRequest) {
  const corsHeaders = createDynamicOriginCorsHeaders(req, { methods: 'POST, OPTIONS' });
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file provided' },
        { status: 400, headers: corsHeaders }
      );
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { success: false, error: 'File size must be between 1 byte and 25 MB.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const rawExt = path.extname(file.name || '').toLowerCase();
    if (!rawExt || !ALLOWED_EMAIL_ATTACHMENT_EXTS.has(rawExt)) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Unsupported attachment type. Allowed: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, CSV, RTF, JPG, PNG, GIF, WEBP, MP3, WAV, MP4, ZIP.',
        },
        { status: 400, headers: corsHeaders }
      );
    }

    const cleanBase =
      path
        .basename(file.name || 'document', rawExt)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .substring(0, 50) || 'attachment';

    const uniqueFileName = `${cleanBase}_${Date.now()}${rawExt}`;
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'email-attachments');
    await fs.promises.mkdir(uploadsDir, { recursive: true });

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const filePath = path.join(uploadsDir, uniqueFileName);

    await fs.promises.writeFile(filePath, buffer);

    const relativeUrl = `/api/uploads/email-attachments/${uniqueFileName}`;

    return NextResponse.json(
      {
        success: true,
        attachment: {
          filename: file.name || uniqueFileName,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          url: relativeUrl,
        },
      },
      { headers: corsHeaders }
    );
  } catch (error: unknown) {
    console.error('[Email attachment upload error]', error);
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Upload failed') },
      { status: 500, headers: corsHeaders }
    );
  }
}
