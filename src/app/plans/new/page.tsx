import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n/server";
import { listSubjects } from "@/lib/plans-repo";
import { listCurrentClasses } from "@/lib/classes";
import { localSubjects } from "@/lib/goso/local";
import { templateAsPlanContent } from "@/lib/templates";
import { PlanForm } from "@/components/ksp/plan-form";
import { PlanOnboarding } from "@/components/ksp/plan-onboarding";
import { QuickPlanForm } from "@/components/ksp/quick-plan-form";
import { getPlanExamples } from "@/lib/plan-examples";
import { emptyKsp } from "@/lib/types/ksp";

export const dynamic = "force-dynamic";

const validGrade = (grade: number) => Number.isInteger(grade) && grade >= 1 && grade <= 11;

export default async function NewPlanPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/plans/new");
  const { t, locale } = await getDict();
  const np = t.planEditor.newPage;
  const q = t.lessonPlan.quick;
  const sp = await searchParams;
  const exampleKey = typeof sp.example === "string" ? sp.example : "";
  // Шаблон учителя (?templateId=&topic=): структура урока уже на месте.
  const templateId = typeof sp.templateId === "string" ? sp.templateId : "";
  // Предзаполнение из онбординга (?topic=&subjectId=&grade=).
  const preTopic = typeof sp.topic === "string" ? sp.topic.slice(0, 300) : "";
  const preSubjectId = typeof sp.subjectId === "string" ? sp.subjectId : "";
  const preGrade = typeof sp.grade === "string" ? Number(sp.grade) : NaN;
  // Полная форма — по явной просьбе, для шаблона или примера; иначе один короткий путь через ИИ.
  const manual = sp.mode === "manual" || Boolean(templateId) || Boolean(exampleKey);

  if (!manual) {
    const dbSubjects = preSubjectId ? await listSubjects().catch(() => []) : [];
    const preSubject = dbSubjects.find((s) => s.id === preSubjectId)?.name_ru;
    const subjects = localSubjects().map((x) => ({
      name: x.name_ru,
      label: locale === "kk" ? x.name_kz || x.name_ru : x.name_ru,
      min: x.grade_min,
      max: x.grade_max,
    }));
    return (
      <div className="mx-auto max-w-[860px] space-y-8 px-4 py-12 md:px-6 md:py-16">
        <header>
          <p className="editorial-kicker">{np.kicker}</p>
          <h1 className="editorial-display mt-3 text-5xl">{np.title}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">{q.lead}</p>
        </header>
        <QuickPlanForm
          subjects={subjects}
          initial={{ subject: preSubject, grade: validGrade(preGrade) ? preGrade : undefined, topic: preTopic || undefined }}
        />
      </div>
    );
  }

  const [subjects, classes] = await Promise.all([
    listSubjects(),
    listCurrentClasses(user.id).catch(() => []),
  ]);
  const examples = getPlanExamples(subjects);
  const selected = examples.find((e) => e.key === exampleKey);
  const templateContent = templateId
    ? await templateAsPlanContent(user.id, templateId, preTopic).catch(() => null)
    : null;
  const basePlan = selected?.plan;
  const knownSubject = preSubjectId && subjects.some((s) => s.id === preSubjectId) ? preSubjectId : "";
  const initialPlan = templateContent
    ? {
      ...basePlan,
      content: templateContent,
      grade: validGrade(preGrade) ? preGrade : basePlan?.grade ?? 5,
    }
    : preTopic || knownSubject || validGrade(preGrade)
    ? {
      ...basePlan,
      subject_id: knownSubject || basePlan?.subject_id,
      grade: validGrade(preGrade) ? preGrade : basePlan?.grade,
      content: { ...(basePlan?.content ?? emptyKsp()), topic: preTopic || basePlan?.content?.topic || "" },
    }
    : basePlan;

  return (
    <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-12 md:px-6 md:py-16">
      <header className="border-b border-border pb-7">
        <Link href="/plans/new" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" /> {q.backToAi}
        </Link>
        <p className="editorial-kicker mt-5">{q.manualKicker}</p>
        <h1 className="editorial-display mt-3 text-5xl">{np.title}</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">{np.lead}</p>
      </header>
      {!templateContent && examples.length > 0 && (
        <details className="rounded-2xl border border-border bg-surface p-5" open={Boolean(selected)}>
          <summary className="cursor-pointer text-sm font-bold">{q.examples}</summary>
          <div className="mt-4"><PlanOnboarding examples={examples} selectedKey={selected?.key} /></div>
        </details>
      )}
      <PlanForm
        key={selected?.key ?? "manual"}
        subjects={subjects}
        classes={classes.map((c) => ({
          id: c.id,
          name: c.name,
          studentsCount: c.studentsCount,
          boysCount: c.boysCount,
          girlsCount: c.girlsCount,
          subgroupsCount: c.subgroups.length,
        }))}
        initialPlan={initialPlan}
        exampleKey={selected?.key}
      />
    </div>
  );
}
