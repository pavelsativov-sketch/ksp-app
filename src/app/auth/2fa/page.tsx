import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getOrInitOs2faStatus } from "@/lib/security/os-totp";
import { Os2faGate } from "@/components/workspace/os-2fa-gate";

export const dynamic = "force-dynamic";

function safeNext(raw: string | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/dashboard";
  }
  return raw;
}

export default async function Auth2faPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const nextUrl = safeNext(params.next);

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(nextUrl)}`);
  }

  const status = await getOrInitOs2faStatus(user.id, user.email);
  if (status.unlocked) {
    redirect(nextUrl);
  }

  return (
    <main className="min-h-screen bg-background">
      <Os2faGate initialStatus={status} userEmail={user.email} nextUrl={nextUrl} />
    </main>
  );
}
