"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { useUiLocale } from "@/components/i18n/use-ui-locale";

/** Выгрузка отчёта класса или ученика: Excel (.xlsx) и PDF (страница печати). Без класса кнопок нет. */
export interface ExportButtonsProps { className?: string; subject?: string; /** Непрозрачный id ученика (student-ref.ts), не ФИО. */ studentRef?: string }

const linkCls =
  "inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium hover:border-primary hover:text-primary";

function exportHref(format: "xlsx" | "pdf", { className, subject, studentRef }: ExportButtonsProps): string {
  const q = new URLSearchParams({ format, class: className ?? "" });
  if (subject) q.set("subject", subject);
  if (studentRef) q.set("student", studentRef);
  return `/api/performance/export?${q.toString()}`;
}

export function ExportButtons(props: ExportButtonsProps) {
  const { locale } = useUiLocale();
  if (!props.className) return null;
  const kk = locale === "kk";
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <a className={linkCls} href={exportHref("xlsx", props)} download title={kk ? "Есепті Excel-ге жүктеу" : "Скачать отчёт в Excel"}>
        <FileSpreadsheet aria-hidden="true" className="size-4" />
        <span>Excel</span>
      </a>
      <a className={linkCls} href={exportHref("pdf", props)} target="_blank" rel="noopener" title={kk ? "Есепті PDF ретінде басып шығару" : "Распечатать отчёт в PDF"}>
        <FileText aria-hidden="true" className="size-4" />
        <span>PDF</span>
      </a>
    </div>
  );
}
