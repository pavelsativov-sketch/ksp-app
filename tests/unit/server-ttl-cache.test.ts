import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerTtlCache } from "@/lib/perf/ttl-cache";

describe("ServerTtlCache", () => {
  const prevVitest = process.env.VITEST;
  const prevNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (prevVitest === undefined) delete process.env.VITEST;
    else process.env.VITEST = prevVitest;
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
  });

  function enableCacheInTest() {
    delete process.env.VITEST;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  }

  it("caches values within TTL and expires them afterwards", async () => {
    enableCacheInTest();
    const cache = new ServerTtlCache(10);
    const loader = vi.fn(async () => "value-1");

    const v1 = await cache.getOrLoad("k1", 50, loader);
    const v2 = await cache.getOrLoad("k1", 50, loader);
    expect(v1).toBe("value-1");
    expect(v2).toBe("value-1");
    expect(loader).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 70));
    const v3 = await cache.getOrLoad("k1", 50, loader);
    expect(v3).toBe("value-1");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("deduplicates concurrent in-flight loads (single-flight)", async () => {
    enableCacheInTest();
    const cache = new ServerTtlCache(10);
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return { ok: true, calls };
    };

    const [a, b, c] = await Promise.all([
      cache.getOrLoad("same", 5_000, loader),
      cache.getOrLoad("same", 5_000, loader),
      cache.getOrLoad("same", 5_000, loader),
    ]);

    expect(calls).toBe(1);
    expect(a).toEqual({ ok: true, calls: 1 });
    expect(b).toEqual({ ok: true, calls: 1 });
    expect(c).toEqual({ ok: true, calls: 1 });
  });

  it("supports prefix invalidation and bounded eviction", () => {
    enableCacheInTest();
    const cache = new ServerTtlCache(5);
    cache.set("school-ctx:u1:a", 1, 10_000);
    cache.set("school-ctx:u1:b", 2, 10_000);
    cache.set("school-ctx:u2:a", 3, 10_000);

    cache.invalidatePrefix("school-ctx:u1:");
    expect(cache.get("school-ctx:u1:a")).toBeUndefined();
    expect(cache.get("school-ctx:u1:b")).toBeUndefined();
    expect(cache.get("school-ctx:u2:a")).toBe(3);

    for (let i = 0; i < 10; i += 1) {
      cache.set(`item:${i}`, i, 10_000);
    }
    expect(cache.get("item:9")).toBe(9);
  });
});
