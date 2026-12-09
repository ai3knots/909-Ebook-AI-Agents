import { NextRequest, NextResponse } from 'next/server';
import { inngest } from '@/inngest/client';
import { buildInngestHealthReport } from '@/lib/inngestHealth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const report = await buildInngestHealthReport(request.url);
    return NextResponse.json(report, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        healthy: false,
        error: error?.message || 'Failed to inspect Inngest health',
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  const started = Date.now();
  try {
    const result = await inngest.send({
      name: 'system/health.ping',
      data: {
        source: 'admin_health_monitor',
        timestamp: new Date().toISOString(),
      },
    });
    const latencyMs = Date.now() - started;
    const ids = Array.isArray((result as any)?.ids) ? (result as any).ids : [];
    return NextResponse.json({
      success: true,
      ids,
      latencyMs,
      message: 'Inngest accepted the test ping event.',
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        latencyMs: Date.now() - started,
        error: error?.message || 'Inngest event dispatch failed',
      },
      { status: 500 }
    );
  }
}
