"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Loader2, ShieldCheck, ShieldAlert, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Dict } from "@/lib/i18n/dictionaries";
import type { Os2faSummary } from "@/lib/security/os-totp";

type Strings = Dict["profile"]["twoFactor"];
type Mode = "idle" | "regenerate_backup" | "rebind_start" | "rebind_confirm";
type ProofKind = "code" | "password";

async function manage(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/os/2fa/manage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !data?.ok) throw new Error(typeof data?.error === "string" ? data.error : "");
  return data;
}

/** Раздел профиля «Двухфакторная защита»: статус, резервные коды, перепривязка телефона. */
export function TwoFactorSection({ summary, t, locale }: { summary: Os2faSummary; t: Strings; locale: string }) {
  const [backupLeft, setBackupLeft] = useState(summary.backupCodesRemaining);
  const [mode, setMode] = useState<Mode>("idle");
  const [proofKind, setProofKind] = useState<ProofKind>("code");
  const [proof, setProof] = useState("");
  const [newCode, setNewCode] = useState("");
  const [qr, setQr] = useState<{ qrDataUrl: string; manualSecret: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function reset() {
    setMode("idle");
    setProof("");
    setNewCode("");
    setQr(null);
    setError(null);
  }

  async function run(body: Record<string, unknown>, onOk: (data: Record<string, unknown>) => void) {
    setPending(true);
    setError(null);
    setInfo(null);
    try {
      onOk(await manage(body));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.error);
    } finally {
      setPending(false);
    }
  }

  function submitProof(e: React.FormEvent) {
    e.preventDefault();
    const action = mode;
    const proofBody = proofKind === "code" ? { code: proof.trim() } : { password: proof };
    void run({ action, ...proofBody }, (data) => {
      setProof("");
      if (action === "regenerate_backup") {
        const list = data.backupCodes as string[];
        setCodes(list);
        setBackupLeft(list.length);
        setMode("idle");
      } else {
        setQr({ qrDataUrl: String(data.qrDataUrl), manualSecret: String(data.manualSecret) });
        setMode("rebind_confirm");
      }
    });
  }

  function submitNewCode(e: React.FormEvent) {
    e.preventDefault();
    void run({ action: "rebind_confirm", code: newCode.trim() }, (data) => {
      const list = data.backupCodes as string[];
      setCodes(list);
      setBackupLeft(list.length);
      reset();
      setInfo(t.rebound);
    });
  }

  async function copyCodes() {
    if (!codes) return;
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* буфер обмена недоступен — коды видны на экране */
    }
  }

  const StatusIcon = summary.enabled ? ShieldCheck : ShieldAlert;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <StatusIcon
          aria-hidden
          className={`mt-0.5 size-5 shrink-0 ${summary.enabled ? "text-emerald-600" : "text-amber-600"}`}
        />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{t.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t.lead}</p>
          <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <dt className="text-muted-foreground">{t.title}</dt>
            <dd className="font-medium">{summary.enabled ? t.statusOn : t.statusOff}</dd>
            {summary.enabled && summary.verifiedAt && (
              <>
                <dt className="text-muted-foreground">{t.since}</dt>
                <dd>{new Date(summary.verifiedAt).toLocaleDateString(locale === "kk" ? "kk-KZ" : "ru-RU")}</dd>
              </>
            )}
            {summary.enabled && (
              <>
                <dt className="text-muted-foreground">{t.backupLeft}</dt>
                <dd className={backupLeft <= 2 ? "font-medium text-amber-700 dark:text-amber-400" : undefined}>
                  {backupLeft}
                  {backupLeft <= 2 && <span className="ml-2 text-xs">{t.backupLow}</span>}
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      {codes && (
        <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="text-sm font-semibold">{t.codesTitle}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.codesLead}</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm sm:grid-cols-4">
            {codes.map((code) => (
              <li key={code} className="rounded-lg border border-border bg-background px-2 py-1.5 text-center tracking-wider">
                {code}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void copyCodes()}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? t.copied : t.copy}
            </Button>
            <Button type="button" size="sm" onClick={() => setCodes(null)}>{t.done}</Button>
          </div>
        </div>
      )}

      {info && <p role="status" className="text-xs text-green-700 dark:text-green-400">{info}</p>}

      {summary.enabled && mode === "idle" && !codes && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setMode("regenerate_backup")}>
            <KeyRound className="size-4" />
            {t.regenerate}
          </Button>
          <Button type="button" variant="outline" onClick={() => setMode("rebind_start")}>
            <Smartphone className="size-4" />
            {t.rebind}
          </Button>
        </div>
      )}

      {(mode === "regenerate_backup" || mode === "rebind_start") && (
        <form onSubmit={submitProof} className="space-y-3 rounded-xl border border-border p-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t.proofLabel}</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              {(["code", "password"] as const).map((kind) => (
                <label key={kind} className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="tfa-proof"
                    checked={proofKind === kind}
                    onChange={() => {
                      setProofKind(kind);
                      setProof("");
                    }}
                  />
                  {kind === "code" ? t.proofCode : t.proofPassword}
                </label>
              ))}
            </div>
          </fieldset>
          <Input
            aria-label={proofKind === "code" ? t.proofCode : t.proofPassword}
            type={proofKind === "code" ? "text" : "password"}
            inputMode={proofKind === "code" ? "numeric" : undefined}
            autoComplete={proofKind === "code" ? "one-time-code" : "current-password"}
            pattern={proofKind === "code" ? "\\d{6}" : undefined}
            maxLength={proofKind === "code" ? 6 : 128}
            required
            value={proof}
            onChange={(e) => setProof(e.target.value)}
            disabled={pending}
          />
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              {t.confirm}
            </Button>
            <Button type="button" variant="ghost" onClick={reset} disabled={pending}>{t.cancel}</Button>
          </div>
        </form>
      )}

      {mode === "rebind_confirm" && qr && (
        <form onSubmit={submitNewCode} className="space-y-3 rounded-xl border border-border p-4">
          <p className="text-sm text-muted-foreground">{t.rebindLead}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URL с QR-кодом */}
          <img src={qr.qrDataUrl} alt="QR" width={200} height={200} className="rounded-lg border border-border bg-white" />
          <p className="text-xs text-muted-foreground">
            {t.manualKey}: <code className="break-all font-mono">{qr.manualSecret}</code>
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="tfa-new-code">{t.newCode}</Label>
            <Input
              id="tfa-new-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              disabled={pending}
            />
          </div>
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              {t.confirm}
            </Button>
            <Button type="button" variant="ghost" onClick={reset} disabled={pending}>{t.cancel}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
