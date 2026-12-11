import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool, formatSchoolSubtitle } from "@/lib/school/active";
import { getCurriculumProgress } from "@/lib/school-analytics";
import { requireSchoolAccess } from "@/lib/school";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
import { getDict } from "@/lib/i18n/server";
import { NoSchool } from "@/components/school/no-school";
import { CurriculumManager } from "@/components/school/curriculum-manager";

export const dynamic = "force-dynamic";

export default async function CurriculumPage() {
  const user = await getCurrentUser();
  const school = user ? await getActiveSchool(user.id) : null;
  if (!school?._id) return <NoSchool />;

  const schoolId = school._id.toString();
  const [member, { locale }] = await Promise.all([requireSchoolAccess(user!.id, schoolId), getDict()]);
  const isKk = locale === "kk";
  // Как в GET /api/school/[id]/curriculum: без school:plans:read_all — только свои КТП.
  const canReadAll = hasSchoolPermission(member.role, member.granted_permissions, "school:plans:read_all");
  const rows = await getCurriculumProgress(schoolId, canReadAll ? undefined : user!.id);
  const plans = rows.flatMap((plan) => plan._id ? [{
    id: plan._id.toString(),
    subject: plan.subject,
    class_name: plan.class_name,
    academic_year: plan.academic_year,
    total_hours: plan.total_hours,
    lessons: plan.lessons,
  }] : []);
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 md:px-6">
    <header><p className="editorial-kicker">{isKk ? "Мектеп" : "Школа"}</p><h1 className="editorial-display mt-1 text-3xl">{isKk ? "КТЖ" : "КТП"}</h1><p className="mt-1 text-sm text-muted-foreground">{formatSchoolSubtitle(school)}</p></header>
    <CurriculumManager isKk={isKk} schoolId={schoolId} initialPlans={plans} academicYear={school.academic_year} />
  </main>;
}
