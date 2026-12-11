import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccessiblePlan, getSubjectById } from "@/lib/plans-repo";
import { getClassById } from "@/lib/classes";
import { getCurrentUser } from "@/lib/auth";
import { getDb, COL, isMongoConfigured } from "@/lib/mongo";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PlanView } from "@/components/ksp/plan-view";
import { PrintButton } from "@/components/ksp/print-button";
import { ClonePlanButton } from "@/components/ksp/clone-plan-button";
import { KitPanel } from "@/components/ksp/kit-panel";
import { LikeButton } from "@/components/ksp/like-button";
import { ReportPlanButton } from "@/components/ksp/report-plan-button";
import { DeletePlanButton } from "@/components/ksp/delete-plan-button";
import { BilimclassPushButton } from "@/components/ksp/bilimclass-push-button";
import { AssignHomeworkButton } from "@/components/assignments/assign-homework-button";
import { QualityGate } from "@/components/ksp/quality-gate";
import { QrCard } from "@/components/ksp/qr-card";
import { SaveTemplateButton } from "@/components/templates/save-template-button";
import { PlanFeedback } from "@/components/ksp/plan-feedback";
import { SchoolApprovalPanel } from "@/components/school/school-approval-panel";
import { schoolApprovalCopy } from "@/lib/school-approval-copy";
import { getActiveSchool } from "@/lib/school/active";
import { getDict } from "@/lib/i18n/server";
import { getSchoolClasses, requireSchoolAccess } from "@/lib/school";
import { getAssignedSchoolClassNames } from "@/lib/school-permissions";
import { hasSchoolPermission } from "@/lib/school/role-matrix";
import { siteUrl } from "@/lib/site";
import { getComments, getReviews, getUserNames, toPublicComment, toPublicReview } from "@/lib/comments";
import type { PublicComment, PublicReview } from "@/lib/comments";
import { log } from "@/lib/logger";
import type { LessonPlanRow } from "@/lib/types/ksp";
import { PlanActionsMenu, PlanMenuGroup } from "@/components/ksp/plan-actions-menu";
import { fill } from "@/lib/i18n/dictionaries";
import { Archive, CalendarDays, ClipboardCheck, Clock, Download, Edit, FileText, History as HistoryIcon, Languages, MoreHorizontal, Presentation, Printer } from "lucide-react";
import { ThreeStage } from "@/components/three/three-stage";
import l from "@/components/app/lesson.module.css";

export const dynamic = "force-dynamic";

interface PlanLikeDoc {
  _id: string;
  user_id: string;
  plan_id: string;
  createdAt: Date;
}

function hasTasks(plan: LessonPlanRow): boolean {
  const s = plan.content?.stages;
  if (!s) return false;
  return Boolean(
    (s.beginning.tasks?.length ?? 0) +
      (s.middle.tasks?.length ?? 0) +
      (s.end.tasks?.length ?? 0),
  );
}

export default async function PlanViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  // Mongo из Казахстанских сетей отвечает медленно и иногда падает целиком.
  // Раньше это давало 500 на весь экран; теперь — понятное сообщение с
  // предложением повторить, а стек ошибки уходит в лог.
  let plan: Awaited<ReturnType<typeof getAccessiblePlan>>;
  try {
    plan = await getAccessiblePlan(id, user?.id ?? null);
  } catch (error) {
    log.error("Не удалось загрузить план", {
      id,
      error: error instanceof Error ? error.message : String(error),
    });
    const { t: errT } = await getDict();
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle className="editorial-display text-3xl">{errT.lessonPlan.page.dbDownTitle}</CardTitle>
            <CardDescription>{errT.lessonPlan.page.dbDownText}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }
  if (!plan) notFound();

  const isOwner = user?.id === plan.owner_id;

  // Контекст урока для всех раздаточных (лист, памятки, кроссворд).
  const handoutKspContext = plan.content ? {
    learningObjectives: plan.content.learningObjectives?.map(obj => `${obj.code} ${obj.text}`) || [],
    assessmentCriteria: plan.content.assessmentCriteria || [],
    stages: [
      { stage: "start", activities: plan.content.stages?.beginning?.studentActions || "" },
      { stage: "middle", activities: plan.content.stages?.middle?.studentActions || "" },
      { stage: "end", activities: plan.content.stages?.end?.studentActions || "" },
    ],
  } : undefined;

  // Всё ниже от плана зависит, а друг от друга нет. Раньше около 12 запросов к базе шли
  // по очереди, и сервер отвечал за 3,7 с; теперь они идут одновременно.
  const loadSubjectName = async () => {
    if (!plan.subject_id) return "—";
    const subj = await getSubjectById(plan.subject_id);
    return subj?.name_ru || "—";
  };
  const loadApproval = async () => {
    const [approvalSchool, dict] = await Promise.all([
      isOwner && user ? getActiveSchool(user.id) : Promise.resolve(null),
      getDict(),
    ]);
    let classNames: string[] = [];
    if (approvalSchool?._id && user && isOwner) {
      const schoolId = approvalSchool._id.toString();
      const member = await requireSchoolAccess(user.id, schoolId);
      if (hasSchoolPermission(member.role, member.granted_permissions, "school:students:read_all")) {
        classNames = await getSchoolClasses(schoolId);
      } else if (hasSchoolPermission(member.role, member.granted_permissions, "school:students:read_assigned")) {
        classNames = await getAssignedSchoolClassNames(schoolId, user.id);
      }
    }
    return { approvalSchool, dict, classNames };
  };
  // Лайки: счётчик + лайкнул ли текущий пользователь. Некритичны: при сбое — нули.
  const loadLikes = async () => {
    try {
      if (!isMongoConfigured()) return { likes: 0, liked: false };
      const db = await getDb();
      const likesCollection = db.collection<PlanLikeDoc>(COL.planLikes);
      const [count, own] = await Promise.all([
        likesCollection.countDocuments({ plan_id: plan.id }),
        user && !isOwner ? likesCollection.findOne({ _id: `${user.id}:${plan.id}` }) : Promise.resolve(null),
      ]);
      return { likes: count, liked: Boolean(own) };
    } catch {
      return { likes: 0, liked: false };
    }
  };
  // Комментарии и отзывы некритичны: при сбое показываем пустые списки.
  const loadComments = async (): Promise<PublicComment[]> => {
    try {
      if (!isMongoConfigured() || !user) return [];
      const rawComments = await getComments(plan.id);
      const names = await getUserNames(rawComments.map((c) => c.user_id));
      return rawComments.map((c) => toPublicComment(c, names));
    } catch {
      return [];
    }
  };
  const loadReviews = async (): Promise<PublicReview[]> => {
    try {
      if (!isMongoConfigured() || !user) return [];
      const rawReviews = await getReviews(plan.id);
      const names = await getUserNames(rawReviews.map((r) => r.reviewer_id));
      return rawReviews.map((r) => toPublicReview(r, names));
    } catch {
      return [];
    }
  };

  const [subjectName, approval, likeState, comments, reviews, linkedClass] = await Promise.all([
    loadSubjectName(),
    loadApproval(),
    loadLikes(),
    loadComments(),
    loadReviews(),
    isOwner && user && plan.class_id ? getClassById(user.id, plan.class_id).catch(() => null) : Promise.resolve(null),
  ]);
  const { approvalSchool, dict } = approval;
  const approvalClassNames = approval.classNames;
  const approvalLocale = dict.locale;
  const approvalCopy = schoolApprovalCopy[approvalLocale];
  const p = dict.t.lessonPlan.page;
  const { likes, liked } = likeState;

  const allTasks = [
    ...(plan.content?.stages?.beginning?.tasks || []),
    ...(plan.content?.stages?.middle?.tasks || []),
    ...(plan.content?.stages?.end?.tasks || [])
  ];
  const classLabelForLesson = linkedClass?.name || plan.content?.header?.grade?.trim() || "";
  const classRosterBadge = linkedClass
    ? [
        linkedClass.name,
        linkedClass.studentsCount !== null ? fill(p.studentsShort, { n: linkedClass.studentsCount }) : null,
        linkedClass.boysCount !== null || linkedClass.girlsCount !== null
          ? fill(p.boysGirls, { boys: linkedClass.boysCount ?? "—", girls: linkedClass.girlsCount ?? "—" })
          : null,
        linkedClass.subgroups.length > 0 ? fill(p.subgroupsShort, { n: linkedClass.subgroups.length }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  const journalQuickParams = new URLSearchParams();
  if (classLabelForLesson) journalQuickParams.set("class", classLabelForLesson);
  if (subjectName && subjectName !== "—") journalQuickParams.set("subject", subjectName);
  if (plan.content?.header?.date && /^\d{4}-\d{2}-\d{2}$/.test(plan.content.header.date)) {
    journalQuickParams.set("date", plan.content.header.date);
  }
  const journalHref = journalQuickParams.size > 0 ? `/gradebook?${journalQuickParams.toString()}` : "/gradebook";
  const topic = plan.content?.topic || plan.title;
  const footer = plan.content.header.school || plan.content.header.teacherName || undefined;
  const canReport = Boolean(user) && !isOwner && plan.visibility === "public";

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 px-4 py-4 md:px-6">
      <header className={`${l.banner} no-print`}>
        <div className={l.bannerCopy}>
          <p className={l.bannerMeta}>{[subjectName, classRosterBadge || fill(p.gradeLabel, { grade: plan.grade })].filter(Boolean).join(" · ")}</p>
          <h1 className={l.bannerTitle}>{topic}</h1>
          {/* Одно главное действие, правка и два меню: каждый пункт встречается на странице один раз. */}
          <div className={l.bannerActions}>
            <Button asChild className={l.primaryAction}>
              <Link href={`/plans/${plan.id}/timer`}>
                <Clock /> {p.teach}
              </Link>
            </Button>
            {isOwner && (
              <Button asChild variant="outline">
                <Link href={`/plans/${plan.id}/edit`}>
                  <Edit /> {p.edit}
                </Link>
              </Button>
            )}
            <PlanActionsMenu label={p.download} icon={<Download aria-hidden="true" />}>
              <PlanMenuGroup>
                <a href={`/api/export/docx/${plan.id}`}><FileText aria-hidden="true" /> {p.word}</a>
                <PrintButton><Printer aria-hidden="true" /> {p.print}</PrintButton>
                {/* Конструктор — единственный путь к PowerPoint у автора; гостю доступен готовый файл. */}
                {isOwner
                  ? <Link href={`/plans/${plan.id}/presentation`}><Presentation aria-hidden="true" /> {p.pptxBuilder}</Link>
                  : <a href={`/api/export/pptx/${plan.id}`}><Presentation aria-hidden="true" /> {p.pptx}</a>}
                <a href={`/api/export/zip/${plan.id}`}><Archive aria-hidden="true" /> {p.zip}</a>
                {isOwner && hasTasks(plan) && (
                  <a href={`/api/offline/export?planId=${plan.id}`} download><Download aria-hidden="true" /> {p.offlineTest}</a>
                )}
              </PlanMenuGroup>
            </PlanActionsMenu>
            {(isOwner || user) && (
              <PlanActionsMenu label={p.more} icon={<MoreHorizontal aria-hidden="true" />}>
                {isOwner && (
                  <PlanMenuGroup>
                    <Link href={journalHref}><ClipboardCheck aria-hidden="true" /> {p.journal}</Link>
                    <AssignHomeworkButton
                      planId={plan.id}
                      planTitle={plan.title}
                      subject={subjectName}
                      grade={plan.grade}
                      planTasks={allTasks.map((t, i) => ({
                        ref: `${plan.id}:${i}`,
                        question: t.question,
                        type: t.type,
                        points: t.points,
                        from: plan.title,
                      }))}
                    />
                  </PlanMenuGroup>
                )}
                <PlanMenuGroup>
                  {isOwner && <SaveTemplateButton plan={plan} />}
                  {isOwner && <Link href={`/plans/${plan.id}/history`}><HistoryIcon aria-hidden="true" /> {p.history}</Link>}
                  {isOwner && <Link href={`/plans/${plan.id}/edit?tab=goals`}><Languages aria-hidden="true" /> {p.translate}</Link>}
                  {isOwner && <ClonePlanButton planId={plan.id} />}
                  {canReport && <ReportPlanButton planId={plan.id} />}
                </PlanMenuGroup>
                {isOwner && (
                  <PlanMenuGroup>
                    <BilimclassPushButton
                      planId={plan.id}
                      topic={topic}
                      subjectName={subjectName}
                      grade={plan.grade}
                      classLabel={classLabelForLesson || undefined}
                      date={plan.content?.header?.date}
                      learningObjectives={handoutKspContext?.learningObjectives ?? []}
                      homework={plan.content?.stages?.end?.homework}
                      schoolId={approvalSchool?._id ? approvalSchool._id.toString() : null}
                      language={plan.language}
                    />
                  </PlanMenuGroup>
                )}
                {isOwner && (
                  <PlanMenuGroup danger>
                    <DeletePlanButton planId={plan.id} />
                  </PlanMenuGroup>
                )}
              </PlanActionsMenu>
            )}
            {user && !isOwner && <ClonePlanButton planId={plan.id} take />}
            <LikeButton planId={plan.id} initialLikes={likes} initiallyLiked={liked} canLike={Boolean(user) && !isOwner} />
          </div>
        </div>
        <div className={l.bannerRobot}><ThreeStage scene="robot" className={l.fill} /></div>
      </header>

      <section id="materials" aria-labelledby="materials-title" className={`${l.section} no-print`}>
        <h2 id="materials-title" className={l.sectionTitle}>{p.materialsTitle}</h2>
        {isOwner && plan.content ? (
          <KitPanel
            kit={plan.content.kit}
            ctx={{ planId: plan.id, topic, subject: subjectName, grade: plan.grade, language: plan.language, kspContext: handoutKspContext ?? undefined, values: plan.content.values }}
            footer={footer}
            hasTasks={hasTasks(plan)}
          />
        ) : (
          // Все материалы урока живут в KitPanel у автора; чужой план сначала берут себе.
          <p className={l.note}>{p.authorOnly}</p>
        )}
        {/* КТП живёт в долгосрочных планах: отдельный конструктор здесь давал второй, несвязанный КТП. */}
        {isOwner && (
          <div className={l.ktp}>
            <CalendarDays aria-hidden="true" className={l.ktpIcon} />
            <div className={l.ktpCopy}>
              <b>{p.ktpTitle}</b>
              <p>{p.ktpText}</p>
            </div>
            <Button asChild variant="outline"><Link href="/longterm">{p.ktpCta}</Link></Button>
          </div>
        )}
      </section>

      {isOwner && (
        <details className={`${l.more} no-print`}>
          <summary>{p.qualityTitle}</summary>
          <div className={l.moreBody}>
            <QualityGate content={plan.content} planId={plan.id} language={plan.language} />
            {approvalSchool?._id ? (
              <SchoolApprovalPanel schoolId={approvalSchool._id.toString()} planId={plan.id} currentUpdatedAt={plan.updated_at} locale={approvalLocale} mode="owner" availableClasses={approvalClassNames} initialClassName={plan.content.header.grade} />
            ) : (
              <Card><CardHeader><CardTitle>{approvalCopy.queueTitle}</CardTitle><CardDescription>{approvalCopy.noSchool} <Link className="underline" href="/school">{approvalCopy.open}</Link></CardDescription></CardHeader></Card>
            )}
            {!plan.moderationHidden && <div className="max-w-xs"><QrCard url={`${siteUrl}/plans/${plan.id}`} title={plan.title} /></div>}
          </div>
        </details>
      )}
      {plan.moderationHidden && (
        <p role="alert" className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning no-print">
          {p.hiddenByModeration} {isOwner && p.hiddenOwnerHint}
        </p>
      )}
      <PlanView plan={plan} editable={isOwner} subjectName={subjectName} />
      {user && (
        <div className="no-print">
          <PlanFeedback planId={plan.id} initialComments={comments} initialReviews={reviews} canReview={!isOwner} />
        </div>
      )}
    </div>
  );
}
