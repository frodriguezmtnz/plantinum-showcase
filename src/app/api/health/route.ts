import { NextResponse } from 'next/server';
import { checkHealth } from '@/lib/health';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { status, body } = await checkHealth(() => prisma.$queryRaw`SELECT 1`, {
    release: process.env.VERCEL_GIT_COMMIT_SHA,
  });

  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
