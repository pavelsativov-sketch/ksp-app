/**
 * Лёгкий серверный TTL-кеш с ограничением размера и дедупликацией параллельных запросов
 * (single-flight): если 5 запросов одновременно просят один ключ, в MongoDB уходит ровно 1 запрос.
 *
 * В тестовой среде (VITEST / NODE_ENV=test) кеш автоматически отключается,
 * чтобы юнит-тесты с моками БД всегда получали свежий результат.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class ServerTtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
  }

  private isBypassed(): boolean {
    return Boolean(process.env.VITEST) || process.env.NODE_ENV === "test";
  }

  get<T>(key: string): T | undefined {
    if (this.isBypassed()) return undefined;
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (this.isBypassed() || ttlMs <= 0) return;
    if (this.store.size >= this.maxEntries) {
      // Удаляем просроченные, а если всё ещё полон — самые старые 20%
      const now = Date.now();
      for (const [k, v] of this.store) {
        if (v.expiresAt <= now) this.store.delete(k);
      }
      if (this.store.size >= this.maxEntries) {
        let toDrop = Math.max(1, Math.floor(this.maxEntries * 0.2));
        for (const k of this.store.keys()) {
          this.store.delete(k);
          toDrop -= 1;
          if (toDrop <= 0) break;
        }
      }
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  async getOrLoad<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    if (this.isBypassed() || ttlMs <= 0) {
      return loader();
    }
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;

    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const promise = loader()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) this.store.delete(key);
    }
  }

  clear(): void {
    this.store.clear();
  }
}

declare global {
  var __mektyServerCache: ServerTtlCache | undefined;
}

export function getServerCache(): ServerTtlCache {
  if (!global.__mektyServerCache) {
    global.__mektyServerCache = new ServerTtlCache(600);
  }
  return global.__mektyServerCache;
}
