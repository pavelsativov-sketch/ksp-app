import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiAuth, parseJsonBody } from "@/lib/api-handler";
import { getActiveSchool } from "@/lib/school/active";
import {
  addJournalStudents,
  deleteJournalStudent,
  getJournalState,
  importAssignmentToJournal,
  markAllPresentInJournal,
  markJournalEntriesSynced,
  setJournalCell,
  splitClassSubgroups,
  syncRosterFromHomework,
  updateJournalStudent,
} from "@/lib/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiAuth(
  {
    rateLimit: { prefix: "journal:read", limit: 120, windowMs: 60_000 },
    errorMessage: "Не удалось загрузить электронный журнал",
  },
  async ({ req, user }) => {
    const url = new URL(req.url);
    const className = url.searchParams.get("className") || undefined;
    const subject = url.searchParams.get("subject") || undefined;
    const syncHomework = url.searchParams.get("sync") !== "0";

    const school = await getActiveSchool(user.id).catch(() => null);
    const state = await getJournalState(user.id, {
      schoolId: school?._id?.toString() ?? null,
      syncHomework,
      className,
      subject,
    });

    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  },
);

const genderSchema = z.enum(["M", "F"]).nullable().optional();
const subgroupSchema = z.string().trim().max(24).nullable().optional();

const postSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("add-students"),
      className: z.string().trim().min(1).max(32),
      names: z.array(z.string().trim().min(2).max(100)).min(1).max(80).optional(),
      students: z
        .array(
          z.object({
            fullName: z.string().trim().min(2).max(100),
            gender: genderSchema,
            subgroup: subgroupSchema,
          }),
        )
        .min(1)
        .max(80)
        .optional(),
      defaultGender: genderSchema,
      defaultSubgroup: subgroupSchema,
    })
    .refine(
      (v) => (v.names && v.names.length > 0) || (v.students && v.students.length > 0),
      { message: "Укажите хотя бы одного ученика" },
    ),
  z.object({
    action: z.literal("update-student"),
    studentId: z.string().regex(/^[0-9a-f]{24}$/i),
    fullName: z.string().trim().min(2).max(100).optional(),
    className: z.string().trim().min(1).max(32).optional(),
    gender: genderSchema,
    subgroup: subgroupSchema,
  }),
  z.object({
    action: z.literal("split-subgroups"),
    className: z.string().trim().min(1).max(32),
    mode: z.enum(["alphabetical", "gender", "balanced"]),
  }),
  z.object({
    action: z.literal("set-cell"),
    studentId: z.string().regex(/^[0-9a-f]{24}$/i),
    subject: z.string().trim().min(1).max(80),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    score: z.number().int().min(1).max(10).nullable().optional(),
    attendance: z.enum(["present", "excused", "unexcused", "sick"]).nullable().optional(),
    note: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal("mark-all-present"),
    className: z.string().trim().min(1).max(32),
    subject: z.string().trim().min(1).max(80),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    subgroup: subgroupSchema,
    gender: genderSchema,
  }),
  z.object({
    action: z.literal("mark-bilimclass-synced"),
    className: z.string().trim().max(32).optional(),
    subject: z.string().trim().min(1).max(80),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    studentIds: z.array(z.string().regex(/^[0-9a-f]{24}$/i)).max(200).optional(),
  }),
  z.object({
    action: z.literal("sync-roster"),
  }),
  z.object({
    action: z.literal("import-assignment"),
    assignmentId: z.string().regex(/^[0-9a-f]{24}$/i),
    className: z.string().trim().max(32).optional(),
    subject: z.string().trim().max(80).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
]);

export const POST = withApiAuth(
  {
    rateLimit: { prefix: "journal:write", limit: 180, windowMs: 60_000 },
    errorMessage: "Не удалось сохранить данные в электронный журнал",
  },
  async ({ req, user }) => {
    const parsed = await parseJsonBody(req, postSchema);
    if (parsed.error) return parsed.error;
    const body = parsed.data;

    if (body.action === "add-students") {
      const school = await getActiveSchool(user.id).catch(() => null);
      const res = await addJournalStudents(user.id, {
        className: body.className,
        names: body.names,
        students: body.students,
        defaultGender: body.defaultGender,
        defaultSubgroup: body.defaultSubgroup,
        schoolId: school?._id?.toString() ?? null,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === "update-student") {
      const updated = await updateJournalStudent(user.id, body.studentId, {
        fullName: body.fullName,
        className: body.className,
        gender: body.gender,
        subgroup: body.subgroup,
      });
      return NextResponse.json({ ok: true, updated });
    }

    if (body.action === "split-subgroups") {
      const res = await splitClassSubgroups(user.id, {
        className: body.className,
        mode: body.mode,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === "set-cell") {
      await setJournalCell(user.id, body);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "mark-all-present") {
      const res = await markAllPresentInJournal(user.id, body);
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === "mark-bilimclass-synced") {
      const res = await markJournalEntriesSynced(user.id, body);
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === "sync-roster") {
      const school = await getActiveSchool(user.id).catch(() => null);
      const res = await syncRosterFromHomework(user.id, school?._id?.toString() ?? null);
      return NextResponse.json({ ok: true, ...res });
    }

    const imported = await importAssignmentToJournal(user.id, body);
    return NextResponse.json({ ok: true, ...imported });
  },
);

const deleteSchema = z.object({
  studentId: z.string().regex(/^[0-9a-f]{24}$/i),
});

export const DELETE = withApiAuth(
  {
    rateLimit: { prefix: "journal:delete", limit: 60, windowMs: 60_000 },
    errorMessage: "Не удалось удалить ученика из журнала",
  },
  async ({ req, user }) => {
    const parsed = await parseJsonBody(req, deleteSchema);
    if (parsed.error) return parsed.error;
    const deleted = await deleteJournalStudent(user.id, parsed.data.studentId);
    return NextResponse.json({ ok: true, deleted });
  },
);
