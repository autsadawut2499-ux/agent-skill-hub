import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as listCreatorSkills } from "../src/app/api/creator/skills/route";
import { GET as getOwnedSkill } from "../src/app/api/creator/skills/[slug]/route";

const get = (url: string, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${url}`, { method: "GET", headers: { "x-forwarded-for": `m-${Math.random()}`, ...headers } });

describe("creator manage API without a database", () => {
  const keys = ["DATABASE_URL"] as const;
  let saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
  });
  afterEach(() => {
    for (const k of keys) if (saved[k] !== undefined) process.env[k] = saved[k];
  });

  it("lists no cards when the database is unavailable", async () => {
    const res = await listCreatorSkills(get("/api/creator/skills", { "x-creator-key": "ashc_demo" }));
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.source, "unavailable");
    assert.deepEqual(body.skills, []);
  });

  it("refuses owned-skill detail when the database is unavailable", async () => {
    const res = await getOwnedSkill(get("/api/creator/skills/text-summary", { "x-creator-key": "ashc_demo" }), {
      params: Promise.resolve({ slug: "text-summary" }),
    });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, "unavailable");
  });
});
