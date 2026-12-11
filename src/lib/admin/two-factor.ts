import "server-only";
import { z } from "zod";
import { invalidateUserSessionCache } from "@/lib/auth";
import { COL, getDb, toObjectId } from "@/lib/mongo";
import { resetOs2faBinding } from "@/lib/security/os-totp";
import { AdminError, limitAdmin, requireAdmin } from "./auth";

const resetSchema = z.object({ reason: z.string().trim().max(300).optional() }).strict();

/**
 * Сброс 2FA пользователя администратором (утерян телефон и резервные коды).
 * Повышает session_version: все сессии пользователя закрываются, а вместе с ними
 * и старая 2FA-cookie; при следующем входе он заново сканирует QR-код.
 */
export async function adminResetUserTwoFactor(userId: string, input: unknown) {
  const admin = await requireAdmin();
  await limitAdmin(admin.id, "revoke");
  const id = toObjectId(userId);
  if (!id) throw new AdminError(404, "Пользователь не найден.");
  if (admin.id.toLowerCase() === userId.toLowerCase()) {
    throw new AdminError(403, "Свою 2FA сбросить нельзя: перепривяжите телефон в профиле.");
  }
  const parsed = resetSchema.safeParse(input ?? {});
  if (!parsed.success) throw new AdminError(400, "Причина — до 300 символов.");

  const db = await getDb();
  const user = await db.collection(COL.users).findOneAndUpdate(
    { _id: id },
    { $inc: { session_version: 1 } },
    { projection: { _id: 1 } },
  );
  if (!user) throw new AdminError(404, "Пользователь не найден.");
  const hadBinding = await resetOs2faBinding(userId, "admin_reset", admin.id);
  invalidateUserSessionCache(userId);
  await db.collection(COL.adminActions).insertOne({
    admin_id: admin.id,
    target_user_id: userId,
    action: "reset_2fa",
    payload: { had_binding: hadBinding, ...(parsed.data.reason ? { reason: parsed.data.reason } : {}) },
    at: new Date(),
  });
  return { reset: true, hadBinding };
}
