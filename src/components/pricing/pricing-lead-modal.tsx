"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, School } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type LeadKind = "school_lead" | "support";

export function PricingLeadButton({
  kind = "school_lead",
  label,
  className,
}: {
  kind?: LeadKind;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [organization, setOrganization] = useState("");
  const [teachersCount, setTeachersCount] = useState("15");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          name: name.trim(),
          contact: contact.trim(),
          organization: organization.trim() || undefined,
          teachersCount: Number(teachersCount) > 0 ? Number(teachersCount) : undefined,
          message: message.trim() || undefined,
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Не удалось отправить заявку");
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка отправки");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSubmitted(false);
          setError(null);
          setOpen(true);
        }}
        className={className}
      >
        <School aria-hidden="true" className="size-4" />
        {label}
        <ArrowRight aria-hidden="true" className="size-4" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg rounded-2xl border border-border bg-surface p-6">
          <DialogTitle className="editorial-display text-2xl">
            Заявка на подключение школы
          </DialogTitle>

          {submitted ? (
            <div className="mt-4 space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                <div className="space-y-1">
                  <p className="font-semibold">Заявка принята!</p>
                  <p className="text-muted-foreground">
                    Команда Mekty свяжется с вами по указанному контакту для демонстрации платформы и настройки школы.
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="button" onClick={() => setOpen(false)}>
                  Готово
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-sm">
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

              <div className="grid gap-1.5">
                <label htmlFor="lead-name" className="font-medium">
                  ФИО директора / завуча
                </label>
                <Input
                  id="lead-name"
                  required
                  minLength={2}
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Айгуль Сериковна"
                />
              </div>

              <div className="grid gap-1.5">
                <label htmlFor="lead-contact" className="font-medium">
                  WhatsApp / телефон или Email
                </label>
                <Input
                  id="lead-contact"
                  required
                  minLength={5}
                  maxLength={160}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="+7 777 000 00 00 или teacher@school.kz"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                <div className="grid gap-1.5">
                  <label htmlFor="lead-org" className="font-medium">
                    Школа и город / район
                  </label>
                  <Input
                    id="lead-org"
                    required
                    maxLength={200}
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Школа-гимназия №15, Алматы"
                  />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="lead-teachers" className="font-medium">
                    Педагогов
                  </label>
                  <Input
                    id="lead-teachers"
                    type="number"
                    min={1}
                    max={2000}
                    value={teachersCount}
                    onChange={(e) => setTeachersCount(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <label htmlFor="lead-msg" className="font-medium">
                  Комментарий (необязательно)
                </label>
                <Textarea
                  id="lead-msg"
                  rows={2}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Удобное время для связи или вопросы по подключению"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
                  Отмена
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending && <Loader2 className="size-4 animate-spin" />}
                  Отправить заявку
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PublicSupportForm() {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [organization, setOrganization] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        <div>
          <p className="font-semibold">Обращение отправлено!</p>
          <p className="mt-1 text-muted-foreground">
            Мы получили ваше сообщение и свяжемся по указанному контакту в ближайшее время.
          </p>
        </div>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "support",
          name: name.trim(),
          contact: contact.trim(),
          organization: organization.trim() || undefined,
          message: message.trim(),
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Не удалось отправить сообщение");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка отправки");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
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
          <label htmlFor="pub-name" className="font-medium">Ваше имя</label>
          <Input id="pub-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Айгуль Сериковна" />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="pub-contact" className="font-medium">Email или WhatsApp</label>
          <Input id="pub-contact" required minLength={5} maxLength={160} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="teacher@school.kz или +7 777 …" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="pub-org" className="font-medium">Школа / организация (необязательно)</label>
        <Input id="pub-org" maxLength={200} value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="Школа-гимназия №15, Алматы" />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="pub-msg" className="font-medium">Сообщение</label>
        <Textarea id="pub-msg" required minLength={5} maxLength={1000} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Опишите вопрос, пожелание или запрос на подключение школы" />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        Отправить обращение
      </Button>
    </form>
  );
}
