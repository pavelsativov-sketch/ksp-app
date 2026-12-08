import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdminUserId } from "@/lib/admin/auth";
import { isMongoConfigured } from "@/lib/mongo";
import { Button } from "@/components/ui/button";
import { DeleteAccountForm, PasswordForm, ProfileNameForm } from "@/components/profile/account-forms";
import { ClassesManager } from "@/components/profile/classes-manager";
import { listCurrentClasses } from "@/lib/classes";
import { getDict } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Профиль — Mekty" };

export default async function ProfilePage() {
  if (!isMongoConfigured()) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="editorial-display text-3xl">Профиль недоступен</h1>
        <p className="mt-3 text-sm text-muted-foreground">Настройте MONGODB_URI в .env.local.</p>
      </div>
    );
  }
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/profile");
  const { t } = await getDict();
  const pf = t.profile;

  // Классы и группы учителя — для привязки планов.
  const classes = await listCurrentClasses(user.id).catch(() => []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 md:px-6 md:py-16">
      <p className="editorial-kicker">{pf.kicker}</p>
      <h1 className="editorial-display mt-3 text-4xl">{pf.title}</h1>

      <section className="mt-8 rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-lg font-semibold">{user.fullName ?? "Учитель"}</p>
            <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
          </div>
          {isAdminUserId(user.id) && (
            <Button asChild variant="outline">
              <Link href="/admin">Администрирование</Link>
            </Button>
          )}
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-border bg-surface p-6">
        <ClassesManager classes={classes} />
      </section>

      <section className="mt-8 rounded-2xl border border-border bg-surface p-6">
        <h2 className="editorial-display text-2xl">{pf.settings}</h2>
        <div className="mt-5 space-y-6">
          <ProfileNameForm defaultName={user.fullName ?? ""} />
          <div className="border-t border-border pt-5"><PasswordForm /></div>
          <div className="border-t border-border pt-5">
            <h3 className="text-sm font-semibold">{pf.myData}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{pf.myDataLead}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <a href="/api/profile/export" download>{pf.downloadData}</a>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/privacy/access">Кто видит данные</Link>
              </Button>
            </div>
          </div>
          <div className="border-t border-border pt-5"><DeleteAccountForm /></div>
        </div>
      </section>
    </div>
  );
}
