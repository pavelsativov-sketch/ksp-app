import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

const now = new Date();
const docs = ["me", "someone-else", "system:armanpv"].map((owner_id) => ({
  _id: new ObjectId(), owner_id, title: "T", visibility: "public", status: "ready", created_at: now, updated_at: now,
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: "me" }) }));
vi.mock("@/lib/mongo", () => ({
  COL: { textbooks: "textbooks" },
  isMongoConfigured: () => true,
  getDb: async () => ({
    collection: () => ({ find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => docs }) }) }) }),
  }),
}));

import { GET } from "@/app/api/textbooks/route";

describe("GET /api/textbooks", () => {
  it("returns owner_id only for the caller's own and system textbooks", async () => {
    const body = (await (await GET()).json()) as { textbooks: { owner_id: string | null }[] };
    expect(body.textbooks.map((t) => t.owner_id)).toEqual(["me", null, "system:armanpv"]);
  });
});
