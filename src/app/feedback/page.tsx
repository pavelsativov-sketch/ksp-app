import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { FeedbackForm } from "@/components/feedback/feedback-form";
import { PublicSupportForm } from "@/components/feedback/public-support-form";
import { Button } from "@/components/ui/button";
import { getDict } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDict();
  return { title: t.feedback.metaTitle };
}

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  const [user, { t }, sp] = await Promise.all([getCurrentUser(), getDict(), searchParams]);
  const f = t.feedback;

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <header className="text-center">
        <p className="editorial-kicker">{f.kicker}</p>
        <h1 className="editorial-display mt-3 text-4xl">{f.title}</h1>
        <p className="mt-3 text-muted-foreground">
          {f.lead}
        </p>
      </header>

      {/* Feedback Form */}
      <section id="support" className="mt-10 scroll-mt-24 rounded-xl border border-border bg-surface p-6 md:p-8">
        {user ? (
          <FeedbackForm userId={user.id} t={f} />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="text-lg font-semibold">{f.guestTitle}</h2>
                <p className="text-xs text-muted-foreground">
                  {f.guestLead}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/login?next=/feedback">{f.signIn}</Link>
              </Button>
            </div>
            <PublicSupportForm t={f} initialKind={sp.kind === "school" ? "school_lead" : "support"} />
          </div>
        )}
      </section>

      {/* FAQ Section */}
      <section className="mt-16" aria-labelledby="faq-title">
        <h2 id="faq-title" className="text-2xl font-semibold">{f.faqTitle}</h2>
        <div className="mt-6 space-y-4">
          {f.faqs.map((faq) => (
            <details
              key={faq.q}
              className="group rounded-xl border border-border bg-surface p-4"
            >
              <summary className="cursor-pointer font-medium transition-colors group-open:text-primary">
                {faq.q}
              </summary>
              <p className="mt-3 text-sm text-muted-foreground">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Contact Info */}
      <section className="mt-16" aria-labelledby="contact-title">
        <h2 id="contact-title" className="text-2xl font-semibold">{f.contactTitle}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4">
            <h3 className="font-medium">{f.contactEmail}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              <a href="mailto:support@mekty.kz" className="text-primary hover:underline">
                support@mekty.kz
              </a>
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <h3 className="font-medium">{f.contactDocs}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              <Link href="/library" className="text-primary hover:underline">
                {f.contactDocsLink}
              </Link>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
