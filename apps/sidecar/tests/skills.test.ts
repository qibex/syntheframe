import { describe, expect, it } from "bun:test";
import { createDatabase, seedDefaultStudioData } from "../src/db/client";
import { createApiHandler } from "../src/routes/api";

describe("@syntheframe/sidecar — CRUD скілів (/api/skills)", () => {
  it("сідить стартові скіли, створює, фільтрує, оновлює (toggle/edit) та видаляє скіл", async () => {
    const db = createDatabase(":memory:");
    seedDefaultStudioData(db);
    const handler = createApiHandler(db, ":memory:");

    // 1. GET /api/skills — стартові скіли
    const listRes = await handler(new Request("http://127.0.0.1:4317/api/skills"));
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { skills: Array<{ id: string; slug: string }> };
    expect(listBody.skills.length).toBeGreaterThanOrEqual(4);

    // 2. POST /api/skills — створення нового скілу
    const createRes = await handler(
      new Request("http://127.0.0.1:4317/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Неонове освітлення",
          category: "camera",
          description_uk: "Контрастні акценти на персонажі",
          instructions_md: "# Неон\n\n- Використовуй холодний rim light.",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      ok: boolean;
      skill: { id: string; slug: string; enabled: number; category: string };
    };
    expect(created.ok).toBe(true);
    expect(created.skill.category).toBe("camera");
    expect(created.skill.enabled).toBe(1);

    // 3. PATCH /api/skills/:id — вимкнення та редагування
    const patchRes = await handler(
      new Request(`http://127.0.0.1:4317/api/skills/${created.skill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false, name: "Неонове світло v2" }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      ok: boolean;
      skill: { name: string; enabled: number };
    };
    expect(patched.skill.name).toBe("Неонове світло v2");
    expect(patched.skill.enabled).toBe(0);

    // 4. GET з фільтром category=camera
    const filteredRes = await handler(
      new Request("http://127.0.0.1:4317/api/skills?category=camera")
    );
    const filtered = (await filteredRes.json()) as {
      skills: Array<{ category: string }>;
    };
    expect(filtered.skills.every((s) => s.category === "camera")).toBe(true);

    // 5. DELETE /api/skills/:id
    const delRes = await handler(
      new Request(`http://127.0.0.1:4317/api/skills/${created.skill.id}`, {
        method: "DELETE",
      })
    );
    expect(delRes.status).toBe(200);
  });
});
