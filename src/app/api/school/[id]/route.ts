import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { getSchoolById, requireSchoolAccess, getSchoolMembers, getSchoolStudents } from '@/lib/school';
import { hasSchoolPermission } from '@/lib/school/role-matrix';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const authResult = await requireApiAuth();
    if (authResult.response) return authResult.response;
    const user = authResult.user;
    const { id } = await ctx.params;
    
    const member = await requireSchoolAccess(user.id, id);
    const school = await getSchoolById(id);
    if (!school) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // Списки сотрудников, учеников и код подключения школы раскрываются только при наличии явных прав:
    // обычный учитель получает только карточку школы без персональных данных и секретного кода.
    const canListStaff = hasSchoolPermission(member.role, member.granted_permissions, 'school:members:list');
    const canManageMembers = hasSchoolPermission(member.role, member.granted_permissions, 'school:members:manage');
    const canViewAllStudents = hasSchoolPermission(member.role, member.granted_permissions, 'school:students:read_all');
    const members = canListStaff ? await getSchoolMembers(id) : [];
    const students = canViewAllStudents ? await getSchoolStudents(id) : [];
    const schoolPayload = canManageMembers
      ? school
      : { ...school, code: undefined };

    return NextResponse.json({ 
      school: schoolPayload,
      stats: {
        teachersCount: canListStaff ? members.filter(m => m.role === 'teacher').length : null,
        studentsCount: canViewAllStudents ? students.length : null
      }
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ошибка";
    const status = message.startsWith('Access denied') ? 403 : 500;
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
