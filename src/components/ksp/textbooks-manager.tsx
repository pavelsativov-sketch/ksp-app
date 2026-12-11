"use client";

import { useReducer } from "react";
import type { SubjectRow } from "@/lib/types/ksp";
import { ArmanPvCatalog } from "./textbooks/armanpv-catalog";
import { TextbookUploadForm } from "./textbooks/upload-form";
import { TextbookList } from "./textbooks/textbook-list";

/**
 * Раздел «Учебники»: каталог «Арман-ПВ», загрузка своего PDF и список подключённых.
 * Подключение или загрузка учебника увеличивает `version`, и список перечитывается.
 */
export function TextbooksManager({ subjects }: { subjects: SubjectRow[] }) {
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  return (
    <div className="space-y-6">
      <ArmanPvCatalog subjects={subjects} onImported={bump} />
      <TextbookUploadForm subjects={subjects} onUploaded={bump} />
      <TextbookList version={version} />
    </div>
  );
}
