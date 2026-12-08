import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/api-handler";
import { buildJournalDocx, exportJournalToCsv, getJournalState } from "@/lib/journal";
import { buildBilimClassSyncPlan } from "@/lib/bilimclass-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiAuth(
  {
    rateLimit: { prefix: "journal:export", limit: 30, windowMs: 60_000 },
    errorMessage: "Не удалось выгрузить электронный журнал",
  },
  async ({ req, user }) => {
    const url = new URL(req.url);
    const rawFormat = url.searchParams.get("format");
    const format =
      rawFormat === "docx"
        ? "docx"
        : rawFormat === "bilimclass-csv"
          ? "bilimclass-csv"
          : "csv";
    const className = url.searchParams.get("className") || undefined;
    const subject = url.searchParams.get("subject") || undefined;
    const subgroup = url.searchParams.get("subgroup") || undefined;
    const genderParam = url.searchParams.get("gender");
    const gender = genderParam === "M" || genderParam === "F" ? genderParam : undefined;
    const dateParam = url.searchParams.get("date") || undefined;
    const lang: "ru" | "kz" = url.searchParams.get("lang") === "kz" ? "kz" : "ru";

    const rawState = await getJournalState(user.id, {
      syncHomework: false,
      className,
      subject,
    });

    const filteredStudents = rawState.students.filter((s) => {
      if (subgroup && s.subgroup !== subgroup) return false;
      if (gender && s.gender !== gender) return false;
      return true;
    });
    const allowedIds = new Set(filteredStudents.map((s) => s.id));
    const state = {
      ...rawState,
      students: filteredStudents,
      entries: rawState.entries.filter((e) => allowedIds.has(e.studentId)),
    };

    const slug = `${className || "all"}${subgroup ? `-${subgroup}` : ""}-${subject || "journal"}`
      .replace(/[^\p{L}\p{N}_\- ]/gu, "_")
      .slice(0, 60);

    if (format === "bilimclass-csv") {
      const targetDate =
        dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
          ? dateParam
          : state.dates[state.dates.length - 1] ?? new Date().toISOString().slice(0, 10);
      const dayEntries = state.entries.filter((e) => e.date === targetDate);
      const plan = buildBilimClassSyncPlan({
        className: className || (state.classes[0] ?? "Класс"),
        subgroup: subgroup ?? null,
        subject: subject || (state.subjects[0] ?? "Предмет"),
        date: targetDate,
        students: state.students,
        entries: dayEntries,
        lang,
      });
      return new NextResponse(plan.csvText, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`bilimclass-${slug}-${targetDate}.csv`)}`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "docx") {
      const buf = await buildJournalDocx(state, {
        className,
        subject,
        teacherName: user.fullName ?? user.email,
        lang,
      });
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation".replace(
            "presentationml.presentation",
            "wordprocessingml.document",
          ),
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`journal-${slug}.docx`)}`,
          "Cache-Control": "no-store",
        },
      });
    }

    const csv = exportJournalToCsv(state, { className, subject, lang });
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`journal-${slug}.csv`)}`,
        "Cache-Control": "no-store",
      },
    });
  },
);
