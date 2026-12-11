"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { dictionaries, type Dict } from "@/lib/i18n/dictionaries";

export type SupportKind = "support" | "school_lead";

/**
 * Открытая форма для гостей: вопрос в поддержку или заявка «Подключить школу».
 * Отправляет в /api/leads (валидация zod, honeypot, лимит по IP).
 */
export function PublicSupportForm({
  t = dictionaries.ru.feedback,
  initialKind = "support",
}: {
  t?: Dict["feedback"];
  initialKind?: SupportKind;
}) {
  const [kind, setKind] = useState<SupportKind>(initialKind);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [organization, setOrganization] = useState("");
  const [teachersCount, setTeachersCount] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const isSchool = kind === "school_lead";

  if (done) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
        <div>
          <p className="font-semibold">{t.sent}</p>
          <p className="mt-1 text-muted-foreground">{t.sentLead}</p>
        </div>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const count = Number.parseInt(teachersCount, 10);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          name: name.trim(),
          contact: contact.trim(),
          organization: organization.trim() || undefined,
          teachersCount: isSchool && Number.isFinite(count) && count > 0 ? count : undefined,
          message: message.trim() || undefined,
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || t.sendError);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.sendError);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <div role="radiogroup" aria-label={t.categoryLabel} className="flex flex-wrap gap-2">
        {(["support", "school_lead"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            onClick={() => setKind(value)}
            className={cn(
              "rounded-full border px-4 py-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              kind === value
                ? "border-primary bg-primary text-white"
                : "border-border bg-surface text-foreground hover:border-primary hover:text-primary",
            )}
          >
            {value === "support" ? t.kindSupport : t.kindSchool}
          </button>
        ))}
      </div>
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor="pub-name" className="font-medium">{t.name}</label>
          <Input id="pub-name" required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="pub-contact" className="font-medium">{t.contact}</label>
          <Input id="pub-contact" required minLength={5} maxLength={160} value={contact} onChange={(e) => setContact(e.target.value)} placeholder={t.contactPlaceholder} />
        </div>
      </div>
      <div className={cn("grid gap-4", isSchool && "sm:grid-cols-[1fr_12rem]")}>
        <div className="grid gap-1.5">
          <label htmlFor="pub-org" className="font-medium">{isSchool ? t.organizationRequired : t.organization}</label>
          <Input id="pub-org" required={isSchool} minLength={isSchool ? 2 : undefined} maxLength={200} value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder={t.organizationPlaceholder} />
        </div>
        {isSchool && (
          <div className="grid gap-1.5">
            <label htmlFor="pub-teachers" className="font-medium">{t.teachersCount}</label>
            <Input id="pub-teachers" type="number" inputMode="numeric" min={1} max={2000} value={teachersCount} onChange={(e) => setTeachersCount(e.target.value)} />
          </div>
        )}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="pub-msg" className="font-medium">{t.message}</label>
        <Textarea
          id="pub-msg"
          required={!isSchool}
          minLength={isSchool ? undefined : 5}
          maxLength={3000}
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={isSchool ? t.messageSchoolPlaceholder : t.messagePlaceholder}
        />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {isSchool ? t.sendSchool : t.send}
      </Button>
    </form>
  );
}
