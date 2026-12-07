import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getRunnableSkill, getSkillCard, listSkillCards, saveRun } from "../src/lib/skills/store";
import { GET as listRoute } from "../src/app/api/v1/skills/route";
import { GET as specRoute } from "../src/app/api/v1/skills/[slug]/route";
import { NextRequest } from "next/server";

describe("store without DATABASE_URL", () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  });

  it("lists no invented demo cards", async () => {
    const { source, skills } = await listSkillCards();
    assert.equal(source, "unavailable");
    assert.deepEqual(skills, []);
  });

  it("returns empty when filtering without a database", async () => {
    const { skills } = await listSkillCards("invoice");
    assert.deepEqual(skills, []);
  });

  it("does not invent cards for known demo slugs", async () => {
    assert.equal((await getSkillCard("text-summary")).skill, null);
    assert.equal((await getSkillCard("missing")).skill, null);
    const { runnable } = await getRunnableSkill("text-summary");
    assert.equal(runnable, null);
  });

  it("skips run recording", async () => {
    await saveRun({ skillId: "00000000-0000-0000-0000-000000000000", source: "web", mode: "simulated", input: {}, summary: "", output: {} });
  });

  it("serves the public v1 API with an empty list when offline", async () => {
    const list = await (await listRoute(new NextRequest("http://localhost/api/v1/skills"))).json();
    assert.equal(list.source, "unavailable");
    assert.deepEqual(list.skills, []);
    const missing = await specRoute(new Request("http://localhost/api/v1/skills/review-sentiment"), {
      params: Promise.resolve({ slug: "review-sentiment" }),
    });
    assert.equal(missing.status, 404);
  });

  it("returns empty when the database is unreachable (no demo fallback)", async () => {
    process.env.DATABASE_URL = "postgres://nobody:nothing@127.0.0.1:1/none";
    const original = console.error;
    console.error = () => {};
    try {
      const { source, skills } = await listSkillCards();
      assert.equal(source, "unavailable");
      assert.deepEqual(skills, []);
    } finally {
      console.error = original;
      delete (globalThis as { __db?: unknown }).__db;
    }
  });
});

describe("system AI fallback without invented cards", () => {
  const keys = ["DATABASE_URL", "SYSTEM_AI_API_KEY", "SYSTEM_AI_BASE_URL", "SYSTEM_AI_MODEL"] as const;
  let saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    delete process.env.DATABASE_URL;
    process.env.SYSTEM_AI_API_KEY = "sys-test-key";
    process.env.SYSTEM_AI_BASE_URL = "https://example.test/v1";
    process.env.SYSTEM_AI_MODEL = "gemini-test";
  });
  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("does not invent cards just because a system AI key exists", async () => {
    const { skills } = await listSkillCards();
    assert.deepEqual(skills, []);
    const { runnable } = await getRunnableSkill("text-summary");
    assert.equal(runnable, null);
  });
});
