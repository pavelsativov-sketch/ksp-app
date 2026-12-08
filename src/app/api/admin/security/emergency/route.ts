import { z } from "zod";
import { AdminError, limitAdmin, requireAdmin } from "@/lib/admin/auth";
import { adminJson, readAdminBody } from "@/lib/admin/http";
import {
  adminRevokeAllUserApiKeys,
  adminRevokeStudentLinks,
  forceRevokeUserSessions,
  getEmergencyControls,
  listRecentSecurityEvents,
  updateEmergencyControls,
} from "@/lib/security/emergency";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Некорректный ID пользователя");
const reasonSchema = z.string().trim().min(3, "Укажите причину (минимум 3 символа)").max(240);

const emergencyBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("revoke_sessions"),
    targetUserId: objectIdSchema,
    reason: reasonSchema,
  }),
  z.object({
    action: z.literal("revoke_api_keys"),
    targetUserId: objectIdSchema,
    reason: reasonSchema,
  }),
  z.object({
    action: z.literal("revoke_student_links"),
    targetUserId: objectIdSchema,
    reason: reasonSchema,
  }),
  z.object({
    action: z.literal("revoke_all_student_links"),
    reason: reasonSchema,
  }),
  z.object({
    action: z.literal("update_controls"),
    controls: z.object({
      aiAnalytics: z.boolean().optional(),
      performanceImport: z.boolean().optional(),
      performanceExport: z.boolean().optional(),
      studentLinks: z.boolean().optional(),
    }),
    reason: reasonSchema,
  }),
]);

/** Состояние аварийных рубильников и последние события журнала безопасности (без ПДн). */
export async function GET() {
  return adminJson(async () => {
    const admin = await requireAdmin();
    await limitAdmin(admin.id, "read");
    const [controls, events] = await Promise.all([
      getEmergencyControls(),
      listRecentSecurityEvents(60),
    ]);
    return { controls, events };
  });
}

/** Аварийные действия администратора: сброс сессий, отзыв ключей/ссылок, переключение рубильников. */
export async function POST(request: Request) {
  return adminJson(async () => {
    const admin = await requireAdmin();
    await limitAdmin(admin.id, "revoke");
    const raw = await readAdminBody(request);
    const parsed = emergencyBodySchema.safeParse(raw);
    if (!parsed.success) {
      throw new AdminError(400, parsed.error.issues[0]?.message ?? "Некорректный запрос");
    }
    const payload = parsed.data;

    switch (payload.action) {
      case "revoke_sessions":
        return forceRevokeUserSessions(admin.id, payload.targetUserId, payload.reason);
      case "revoke_api_keys":
        return adminRevokeAllUserApiKeys(admin.id, payload.targetUserId, payload.reason);
      case "revoke_student_links":
        return adminRevokeStudentLinks(admin.id, { targetUserId: payload.targetUserId }, payload.reason);
      case "revoke_all_student_links":
        return adminRevokeStudentLinks(admin.id, { all: true }, payload.reason);
      case "update_controls":
        return updateEmergencyControls(admin.id, payload.controls, payload.reason);
    }
  });
}
