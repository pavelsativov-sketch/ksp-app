import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { TEMPLATE_ROWS } from "@/lib/performance/import";
import { buildXlsx } from "@/lib/performance/xlsx";

export const runtime = "nodejs";

const csvCell = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Шаблон загрузки оценок: ?format=xlsx (по умолчанию) или csv (UTF-8 с BOM, разделитель «;» для Excel). */
export async function GET(req: Request) {
  const auth = await requireApiAuth();
  if (auth.response) return auth.response;
  const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";
  if (format === "csv") {
    const body = "﻿" + TEMPLATE_ROWS.map((r) => r.map(csvCell).join(";")).join("\r\n");
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="mekty-performance-template.csv"',
      },
    });
  }
  const bytes = await buildXlsx([{ name: "Оценки", rows: TEMPLATE_ROWS }]);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="mekty-performance-template.xlsx"',
    },
  });
}
