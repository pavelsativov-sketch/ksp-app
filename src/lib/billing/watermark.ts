import "server-only";

/**
 * Все функции платформы открыты без платных тарифов — водяной знак не добавляется.
 */
export async function resolveWatermark(_user: { id: string } | null): Promise<boolean> {
  void _user;
  return false;
}
