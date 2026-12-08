/**
 * Общие утилиты защиты от фишинга, Open Redirect, Host Header Injection и DoS по размеру тела.
 * Не импортируют Node-специфичные модули, чтобы безопасно работать и в Next.js proxy.ts.
 */

const DEFAULT_API_BODY_LIMIT = 2 * 1024 * 1024; // 2 МБ
const MAX_UPLOAD_TEXTBOOK_BYTES = 55 * 1024 * 1024; // 55 МБ (PDF до 50 МБ + multipart)
const MAX_IMPORT_DOCX_BYTES = 12 * 1024 * 1024; // 12 МБ (.docx до 10 МБ + multipart)
const MAX_KITS_BYTES = 5 * 1024 * 1024; // 5 МБ (комплекты до 3 МБ + JSON)

/**
 * Проверяет и нормализует внутренний путь редиректа (`?next=...`).
 * Отклоняет `//evil.com`, `/\evil.com`, двойное URL-кодирование `%252F%252F`,
 * управляющие символы и любые внешние схемы (`http:`, `javascript:`, `data:`).
 */
export function sanitizeNextPath(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return undefined;

  let decoded = value;
  try {
    for (let i = 0; i < 2; i += 1) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch {
    return undefined;
  }

  if (!decoded.startsWith("/") || decoded.startsWith("//") || decoded.includes("\\")) {
    return undefined;
  }
  if (/[\u0000-\u001f\u007f]/.test(decoded)) return undefined;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(decoded)) return undefined;

  return decoded;
}

/**
 * Проверяет заголовок Host / X-Forwarded-Host на попытку Host Header Injection
 * (подмена домена в ссылках сброса пароля / фишинговых редиректах).
 */
export function isValidHostHeader(rawHost: string | null): boolean {
  if (!rawHost) return true;
  const host = rawHost.trim();
  if (!host || host.length > 253) return false;
  if (/[\s@\\/?#]/.test(host) || /[\u0000-\u001f\u007f]/.test(host)) return false;
  // IPv6 в квадратных скобках, например [::1]:3000
  if (host.startsWith("[")) {
    return /^\[[0-9a-fA-F:]+\](?::\d{1,5})?$/.test(host);
  }
  return /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host);
}

/**
 * Максимально допустимый Content-Length (в байтах) для конкретного API-маршрута.
 */
export function maxPayloadBytesForPath(pathname: string): number {
  if (pathname === "/api/textbooks/upload") return MAX_UPLOAD_TEXTBOOK_BYTES;
  if (pathname === "/api/import/docx" || pathname === "/api/performance/import") return MAX_IMPORT_DOCX_BYTES;
  if (pathname === "/api/kits" || pathname.startsWith("/api/kits/")) return MAX_KITS_BYTES;
  return DEFAULT_API_BODY_LIMIT;
}
