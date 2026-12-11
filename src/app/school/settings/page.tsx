import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getActiveSchool, formatSchoolSubtitle } from "@/lib/school/active";
import { requireSchoolAccess } from "@/lib/school";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
import { canViewSchoolAudit, listSchoolAudit } from "@/lib/school-audit";
import { getDict } from "@/lib/i18n/server";
import { NoSchool } from "@/components/school/no-school";
import { SchoolDetailsForm } from "@/components/school/school-details-form";
import { Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const ROLE_LABEL_RU: Record<string, string> = { director: "Директор", deputy: "Завуч", teacher: "Учитель", admin: "Администратор", student: "Ученик" };
const ROLE_LABEL_KK: Record<string, string> = { director: "Директор", deputy: "Оқу ісінің меңгерушісі", teacher: "Мұғалім", admin: "Әкімші", student: "Оқушы" };

const AUDIT_ACTION_LABEL_RU: Record<string, string> = {
  "class_assignment.created": "Назначен класс",
  "class_assignment.revoked": "Отозван класс",
  "member.role_changed": "Изменена роль",
  "member.removed": "Удалён участник",
  "school.details_updated": "Изменены реквизиты школы",
};
const AUDIT_ACTION_LABEL_KK: Record<string, string> = {
  "class_assignment.created": "Сынып тағайындалды",
  "class_assignment.revoked": "Сынып алынды",
  "member.role_changed": "Рөл өзгертілді",
  "member.removed": "Қатысушы өшірілді",
  "school.details_updated": "Мектеп деректемелері өзгертілді",
};

const FIELD_LABEL_RU: Record<string, string> = { name: "название", region: "область", city: "город", academic_year: "учебный год", language: "язык", shifts: "смены", grading_system: "оценивание" };
const FIELD_LABEL_KK: Record<string, string> = { name: "атауы", region: "облыс", city: "қала", academic_year: "оқу жылы", language: "тіл", shifts: "ауысым", grading_system: "бағалау" };

/** Настройки: реквизиты школы (директор/администратор правят их с записью в аудит), ваша роль и журнал действий. */
export default async function SettingsPage() {
  const user = await getCurrentUser();
  const school = user ? await getActiveSchool(user.id) : null;
  if (!school || !school._id) return <NoSchool />;
  const { locale } = await getDict();
  const isKk = locale === "kk";
  const ROLE_LABEL = isKk ? ROLE_LABEL_KK : ROLE_LABEL_RU;
  const AUDIT_ACTION_LABEL = isKk ? AUDIT_ACTION_LABEL_KK : AUDIT_ACTION_LABEL_RU;

  const schoolId = school._id.toString();
  const member = await requireSchoolAccess(user!.id, schoolId);
  const canListStaff = hasSchoolPermission(member.role, member.granted_permissions, "school:members:list");
  const canManageMembers = hasSchoolPermission(member.role, member.granted_permissions, "school:members:manage");
  const canEditDetails = member.role === "director" || member.role === "admin";
  const canSeeAudit = await canViewSchoolAudit(user!.id, schoolId).catch(() => false);
  const audit = canSeeAudit ? await listSchoolAudit(user!.id, schoolId, 25).catch(() => []) : [];

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 md:px-6">
      <header className="mb-6">
        <p className="editorial-kicker">{isKk ? "Мектеп" : "Школа"}</p>
        <h1 className="editorial-display mt-1 text-3xl">{isKk ? "Мектеп баптаулары" : "Настройки школы"}</h1>
      </header>

      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">{school.name}</CardTitle><CardDescription>{formatSchoolSubtitle(school)}</CardDescription></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {canManageMembers && (
              <Row label={isKk ? "Мұғалімдерді қосу коды" : "Код для подключения учителей"}><span className="tabular-nums font-semibold">{school.code}</span></Row>
            )}
            <Row label={isKk ? "Сіздің рөліңіз" : "Ваша роль"}><span className="font-semibold">{ROLE_LABEL[member.role] ?? member.role}</span></Row>
            {!canEditDetails && (
              <>
                <Row label={isKk ? "Оқыту тілі" : "Язык обучения"}>{school.settings.language === "kk" ? "Қазақша" : (isKk ? "Орысша" : "Русский")}</Row>
                <Row label={isKk ? "Бағалау жүйесі" : "Система оценивания"}>{school.settings.grading_system === "5-point" ? (isKk ? "5 балдық" : "5-балльная") : (isKk ? "10 балдық" : "10-балльная")}</Row>
                <Row label={isKk ? "Ауысымдар" : "Смены"}>{school.settings.shifts}</Row>
              </>
            )}
          </CardContent>
        </Card>

        {canEditDetails && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{isKk ? "Мектеп деректемелері" : "Реквизиты школы"}</CardTitle>
              <CardDescription>{isKk ? "Өзгерістер әрекеттер журналына жазылады." : "Изменения записываются в журнал действий."}</CardDescription>
            </CardHeader>
            <CardContent>
              <SchoolDetailsForm
                schoolId={schoolId}
                isKk={isKk}
                initial={{
                  name: school.name,
                  region: school.region,
                  city: school.city,
                  academic_year: school.academic_year,
                  language: school.settings.language,
                  shifts: school.settings.shifts,
                  grading_system: school.settings.grading_system,
                }}
              />
            </CardContent>
          </Card>
        )}

        {canListStaff && (
          <Link href="/school/teachers" className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-semibold hover:border-primary/40 hover:text-primary">
            <span className="flex items-center gap-2"><Users aria-hidden="true" className="size-4" /> {isKk ? "Қатысушылар мен рөлдер" : "Участники и роли"}</span>
            <span aria-hidden="true">→</span>
          </Link>
        )}

        {canSeeAudit && audit.length > 0 && (
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">{isKk ? "Әрекеттер журналы" : "Журнал действий"}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {audit.map((e) => (
                <p key={e.id} className="flex items-center justify-between gap-3 border-b border-border/60 pb-1.5 last:border-0">
                  <span>
                    {AUDIT_ACTION_LABEL[e.action] ?? e.action}
                    {e.next_role ? `: ${ROLE_LABEL[e.next_role] ?? e.next_role}` : ""}
                    {e.resource_id && e.resource_type === "school_class" ? ` «${e.resource_id}»` : ""}
                    {e.resource_id && e.resource_type === "school" ? ` (${e.resource_id.split(",").map((f) => (isKk ? FIELD_LABEL_KK : FIELD_LABEL_RU)[f] ?? f).join(", ")})` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(e.created_at).toLocaleString(isKk ? "kk-KZ" : "ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </p>
              ))}
            </CardContent>
          </Card>
        )}

        <p className="text-sm text-muted-foreground">
          {isKk ? (
            <>Жаңа мұғалімдер мектеп коды арқылы <Link href="/school/create" className="editorial-link font-semibold">құру/қосылу</Link> бетінде тіркеледі.</>
          ) : (
            <>Новые учителя подключаются по коду школы на странице <Link href="/school/create" className="editorial-link font-semibold">создания/подключения</Link>.</>
          )}
        </p>
      </div>
    </main>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <p className="flex items-center justify-between gap-3 border-b border-border/60 pb-1.5 last:border-0"><span className="text-muted-foreground">{label}</span>{children}</p>;
}
