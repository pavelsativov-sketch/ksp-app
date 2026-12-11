import { notFound, redirect } from "next/navigation";
import { getPlanById, listSubjects } from "@/lib/plans-repo";
import { getCurrentUser } from "@/lib/auth";
import { PlanForm } from "@/components/ksp/plan-form";
import { listCurrentClasses } from "@/lib/classes";
import { getDict } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

const EDITOR_TABS = ["meta", "goals", "context", "flow", "evaluation"] as const;

export default async function EditPlanPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const requestedTab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const initialTab = EDITOR_TABS.find((tab) => tab === requestedTab) ?? "meta";
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/plans/${id}/edit`);
  const typed = await getPlanById(id);
  if (!typed) notFound();
  if (typed.owner_id !== user.id) redirect(`/plans/${id}`);
  const [subjects, classes, { t }] = await Promise.all([
    listSubjects(),
    listCurrentClasses(user.id).catch(() => []),
    getDict(),
  ]);
  const e = t.lessonPlan.editPage;

  return <div className="mx-auto max-w-[1200px] space-y-10 px-4 py-12 md:px-6 md:py-16">
    <header className="border-b border-border pb-7"><p className="editorial-kicker">{e.kicker}</p><h1 className="editorial-display mt-3 text-5xl">{e.title}</h1><p className="mt-3 text-sm text-muted-foreground">{e.lead}</p></header>
    <PlanForm initialTab={initialTab} subjects={subjects} classes={classes.map((c) => ({ id: c.id, name: c.name, studentsCount: c.studentsCount, boysCount: c.boysCount, girlsCount: c.girlsCount, subgroupsCount: c.subgroups.length }))} initialPlan={{ id: typed.id, title: typed.title, subject_id: typed.subject_id, grade: typed.grade, quarter: typed.quarter, class_id: typed.class_id, section: typed.section, visibility: typed.visibility, language: typed.language, content: typed.content, updated_at: typed.updated_at }} />
  </div>;
}
