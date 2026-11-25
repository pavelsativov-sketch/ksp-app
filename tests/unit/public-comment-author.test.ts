import { describe, expect, it } from "vitest";
import { publicUserName, toPublicComment, toPublicReview } from "@/lib/comments";

const names = new Map([
  ["u1", { id: "u1", fullName: "Айгуль Сапарова", email: "aigul@school.kz" }],
  ["u2", { id: "u2", fullName: "  ", email: "secret.person@mail.kz" }],
]);

describe("public comment/review authors", () => {
  it("shows the full name, never the email or its local part", () => {
    expect(publicUserName(names.get("u1"))).toBe("Айгуль Сапарова");
    expect(publicUserName(names.get("u2"))).toBe("Учитель");
    expect(publicUserName(undefined)).toBe("Пользователь");
  });

  it("drops author ids and emails from comments and reviews sent to the client", () => {
    const comment = toPublicComment(
      { id: "c1", plan_id: "p", user_id: "u2", text: "ok", parent_id: null, created_at: "t", updated_at: "t" },
      names,
    );
    const review = toPublicReview(
      { id: "r1", plan_id: "p", reviewer_id: "u1", rating: 5, feedback: "", created_at: "t" },
      names,
    );
    const payload = JSON.stringify([comment, review]);
    expect(payload).not.toMatch(/u1|u2|@|secret/);
    expect(comment.author.name).toBe("Учитель");
    expect(review.reviewer.name).toBe("Айгуль Сапарова");
  });
});
