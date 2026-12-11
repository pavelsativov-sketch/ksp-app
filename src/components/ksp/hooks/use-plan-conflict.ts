"use client";

import { useState } from "react";
import { getPlanConflictSnapshotAction, type PlanConflictSnapshot } from "@/app/actions/plans";

/**
 * Конфликт версий при сохранении: серверная версия новее локальной.
 * Пока конфликт не разрешён (или снапшот грузится), сохранение заблокировано.
 */
export function usePlanConflict(fallbackError: string) {
  const [snapshot, setSnapshot] = useState<PlanConflictSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  async function load(id: string | undefined) {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await getPlanConflictSnapshotAction(id);
      if ("error" in result) {
        setSnapshot(null);
        setLoadError(result.error);
      } else {
        setSnapshot(result);
      }
    } catch {
      setSnapshot(null);
      setLoadError(fallbackError);
    } finally {
      setLoading(false);
    }
  }

  function clear() {
    setSnapshot(null);
    setLoadError(null);
  }

  return { snapshot, loading, loadError, load, clear, blocking: Boolean(snapshot || loading || loadError) };
}
