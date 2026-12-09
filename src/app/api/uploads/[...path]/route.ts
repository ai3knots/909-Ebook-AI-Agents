import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { corsOptionsResponse, createCorsHeaders } from '@/lib/api/cors';

export const dynamic = 'force-dynamic';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
};

const ACTIVE_CONTENT_EXTS = new Set(['.svg', '.html', '.htm', '.xhtml', '.xml', '.js', '.mjs']);

const CORS_HEADERS = createCorsHeaders({
  methods: 'GET, HEAD, OPTIONS',
  headers: 'Range, Content-Type, Authorization',
});

export async function OPTIONS() {
  return corsOptionsResponse(CORS_HEADERS, 204);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> }
) {
  try {
    const resolvedParams = await params;
    const pathSegments = resolvedParams?.path || [];

    if (pathSegments.length === 0) {
      return NextResponse.json(
        { error: 'File path required' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const baseDir = path.resolve(process.cwd(), 'public', 'uploads');
    const safePath = path.resolve(baseDir, ...pathSegments);

    // Strict directory containment check (trailing path.sep prevents sibling-prefix bypass)
    const relativeToBase = path.relative(baseDir, safePath);
    if (
      !relativeToBase ||
      relativeToBase.startsWith('..') ||
      path.isAbsolute(relativeToBase) ||
      !safePath.startsWith(baseDir + path.sep)
    ) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403, headers: CORS_HEADERS }
      );
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(safePath);
    } catch {
      return NextResponse.json(
        { error: 'File not found' },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    if (!stat.isFile()) {
      return NextResponse.json(
        { error: 'Not a file' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const ext = path.extname(safePath).toLowerCase();
    const contentType = MIME_MAP[ext] || 'application/octet-stream';
    const fileBuffer = await fs.promises.readFile(safePath);
    const isActiveContent = ACTIVE_CONTENT_EXTS.has(ext);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': stat.size.toString(),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        ...(isActiveContent
          ? {
              'Content-Security-Policy': "default-src 'none'; sandbox",
              'Content-Disposition': `attachment; filename="${path.basename(safePath).replace(/"/g, '')}"`,
            }
          : {}),
        ...CORS_HEADERS,
      },
    });
  } catch (error) {
    console.error('Error streaming uploaded file:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
