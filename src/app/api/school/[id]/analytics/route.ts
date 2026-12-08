import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { requireSchoolPermission } from '@/lib/school-permissions';
import { getSchoolOverview } from '@/lib/school-analytics';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const authResult = await requireApiAuth();
    if (authResult.response) return authResult.response;
    const user = authResult.user;
    const { id } = await ctx.params;

    await requireSchoolPermission(user.id, id, 'school:reports:read');
    const analytics = await getSchoolOverview(id);

    return NextResponse.json({ analytics }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ошибка";
    const status = message.startsWith('Access denied') ? 403 : 500;
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
