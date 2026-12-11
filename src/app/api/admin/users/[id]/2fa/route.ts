import { adminJson, readAdminBody } from "@/lib/admin/http";
import { adminResetUserTwoFactor } from "@/lib/admin/two-factor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/admin/users/:id/2fa — сбросить привязку аутентификатора пользователя. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminJson(async () => adminResetUserTwoFactor(id, await readAdminBody(request)));
}
