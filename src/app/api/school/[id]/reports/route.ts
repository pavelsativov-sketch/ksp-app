import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { getSchoolById } from '@/lib/school';
import { requireSchoolPermission } from '@/lib/school-permissions';
import { getSchoolReport } from '@/lib/school-report';
import { resolveSchoolPeriod } from '@/lib/school/period';
import { getDict } from '@/lib/i18n/server';
import { schoolReportCopy } from '@/lib/school-report-copy';
import { formatReportTimestamp, resolveReportTimeZone, toCsv, type CsvValue } from '@/lib/school-report-export';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const authResult = await requireApiAuth();
    if (authResult.response) return authResult.response;
    const user = authResult.user;
    const { id } = await ctx.params;
    const url = new URL(req.url);
    const permission = url.searchParams.get('format') === 'csv' ? 'school:reports:export' : 'school:reports:read';
    await requireSchoolPermission(user.id, id, permission);
    const school = await getSchoolById(id);
    if (!school) throw new Error('School not found');
    const { locale } = await getDict();
    const copy = schoolReportCopy[locale];
    const generatedAt = new Date();
    const timeZone = resolveReportTimeZone(url.searchParams.get('timezone'));
    const formattedAt = formatReportTimestamp(generatedAt, locale, timeZone);
    // Те же фильтры, что на странице «Отчёт школы»: CSV совпадает с тем, что видно на экране.
    const q = (key: string) => url.searchParams.get(key) ?? undefined;
    const period = resolveSchoolPeriod({ quarter: q('quarter'), from: q('from'), to: q('to') });
    const { report: data, filter } = await getSchoolReport(id, period, { className: q('class'), subject: q('subject') });
    const periodLabel = `${filter.from} — ${filter.to}`;
    const filterLabel = [filter.className, filter.subject].filter(Boolean).join(' · ') || copy.noFilters;
    const metadata = {
      schoolName: school.name,
      period: periodLabel,
      filters: filterLabel,
      generatedAt: generatedAt.toISOString(),
      formattedAt,
      timeZone,
      disclosure: copy.disclosure,
    };
    const { attendance, quality, curriculum } = data;
    const report = { generatedAt: generatedAt.toISOString(), metadata, filter, data };
    if (url.searchParams.get("format") === "csv") {
      const percent = (value: number | null) => value === null ? copy.noData : `${Math.round(value * 100)}%`;
      const rows: CsvValue[][] = [
        [copy.section, copy.field, copy.value, copy.note, copy.source],
        [copy.metadata, copy.school, school.name, "", copy.sourceEntered],
        [copy.metadata, copy.period, periodLabel, "", copy.sourceComputed],
        [copy.metadata, copy.filters, filterLabel, "", copy.sourceComputed],
        [copy.metadata, copy.exportedAt, formattedAt, "", copy.sourceComputed],
        [copy.metadata, copy.timeZone, timeZone, "", copy.sourceComputed],
        [copy.methodology, copy.disclosure, "", "", copy.sourceComputed],
        [copy.overview, copy.students, data.students, "", copy.sourceEntered],
        [copy.overview, copy.teachers, data.teachers, "", copy.sourceEntered],
        [copy.overview, copy.classes, data.classesCount, "", copy.sourceComputed],
        [copy.overview, copy.attendanceRate, percent(data.attendanceRate), copy.attendanceNote, copy.sourceComputed],
        [copy.overview, copy.curriculumProgress, percent(data.curriculumProgress), copy.curriculumNote, copy.sourceComputed],
        [copy.attendanceSection, copy.class, copy.percent, copy.attendanceCount, copy.source],
        ...attendance.map((item) => [copy.attendanceSection, item.className, `${Math.round(item.rate * 100)}%`, item.total, copy.sourceComputed]),
        [copy.qualitySection, copy.subject, copy.qualityShareHeader, copy.averagePercent, copy.source],
        // Группы < 5 учеников скрыты так же, как на странице.
        ...quality.map((item) => [copy.qualitySection, item.subject || copy.noSubject, item.qualityShare === null ? copy.lowData : percent(item.qualityShare), item.avgRatio === null ? "" : percent(item.avgRatio), copy.sourceComputed]),
        [copy.curriculumSection, copy.subjectClass, copy.completedLessons, copy.totalLessons, copy.source],
        ...curriculum.map((item) => [copy.curriculumSection, `${item.subject} · ${item.class_name}`, item.lessons.filter((lesson) => lesson.status === "completed").length, item.lessons.length, copy.sourceComputed]),
      ];
      return new Response(toCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="school-report-${id}.csv"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    return NextResponse.json({ report }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ошибка";
    const status = message.includes("Access denied") ? 403 : message.includes("not found") ? 404 : 500;
    // Текст внутренней ошибки (БД, драйвер) наружу не отдаём.
    return NextResponse.json({ error: status === 500 ? "Не удалось сформировать отчёт" : message }, { status });
  }
}
