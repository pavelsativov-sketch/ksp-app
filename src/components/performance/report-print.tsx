"use client";

import { useEffect } from "react";
import { PrintReportButton } from "@/components/school/print-report-button";

/** Кнопка печати отчёта; при auto — сразу открывает диалог «Сохранить как PDF». */
export function ReportPrint({ label, auto }: { label: string; auto: boolean }) {
  useEffect(() => {
    if (!auto) return;
    const id = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(id);
  }, [auto]);
  return <PrintReportButton label={label} />;
}
