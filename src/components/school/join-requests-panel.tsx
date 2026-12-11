"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewJoinRequestAction, setJoinApprovalAction } from "@/app/actions/school";
import { Button } from "@/components/ui/button";

export interface JoinRequestItem {
  id: string;
  fullName: string;
  createdAt: string;
}

/** Заявки на вступление по коду школы + переключатель «требовать подтверждение». */
export function JoinRequestsPanel({
  schoolId,
  requests,
  requireApproval,
  isKk,
}: {
  schoolId: string;
  requests: JoinRequestItem[];
  requireApproval: boolean;
  isKk: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<{ ok: true } | { error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if ("error" in result) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <section className="mb-6 rounded-xl border border-border bg-surface p-4" aria-labelledby="join-requests-title">
      <h2 id="join-requests-title" className="font-semibold">{isKk ? "Кіруге өтінімдер" : "Заявки на вступление"}</h2>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={requireApproval}
          disabled={pending}
          onChange={(e) => run(() => setJoinApprovalAction(schoolId, e.target.checked))}
        />
        {isKk ? "Код арқылы кіруді директор растауы керек" : "Требовать подтверждение вступления по коду"}
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {requests.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{isKk ? "Қаралмаған өтінімдер жоқ." : "Новых заявок нет."}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {requests.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <span className="min-w-0 truncate">
                <span className="font-medium">{request.fullName}</span>
                <span className="text-muted-foreground"> · {new Date(request.createdAt).toLocaleDateString(isKk ? "kk-KZ" : "ru-RU")}</span>
              </span>
              <span className="flex gap-2">
                <Button size="sm" disabled={pending} onClick={() => run(() => reviewJoinRequestAction(schoolId, request.id, "approve"))}>
                  {isKk ? "Растау" : "Подтвердить"}
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => reviewJoinRequestAction(schoolId, request.id, "decline"))}>
                  {isKk ? "Бас тарту" : "Отклонить"}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
