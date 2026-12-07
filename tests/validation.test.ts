import assert from "node:assert/strict";
import { test } from "node:test";
import { skillUpdateSchema, skillWriteSchema, slugify } from "../src/lib/skills/validation";
import { validSkill } from "./fixtures";

test("accepts a valid skill and defaults status to draft", () => {
  const parsed = skillWriteSchema.parse(validSkill);
  assert.equal(parsed.status, "draft");
});

test("parses JSON schemas sent as strings", () => {
  const parsed = skillWriteSchema.parse({ ...validSkill, inputSchema: JSON.stringify(validSkill.inputSchema) });
  assert.equal(parsed.inputSchema.type, "object");
});

test("rejects bad slug, non-object schema, required field missing from properties and invalid JSON", () => {
  const result = skillWriteSchema.safeParse({
    ...validSkill,
    slug: "Bad Slug",
    inputSchema: { type: "string" },
    outputSchema: { type: "object", properties: { a: { type: "string" } }, required: ["b"] },
  });
  assert.equal(result.success, false);
  const paths = result.error!.issues.map((i) => i.path.join("."));
  assert.ok(paths.includes("slug"));
  assert.ok(paths.some((p) => p.startsWith("inputSchema")));
  assert.ok(paths.includes("outputSchema.required"));
  assert.equal(skillWriteSchema.safeParse({ ...validSkill, inputSchema: "{oops" }).success, false);
});

test("requires https provider base URL", () => {
  assert.equal(skillWriteSchema.safeParse({ ...validSkill, providerBaseUrl: "http://x.test" }).success, false);
  assert.equal(skillWriteSchema.safeParse({ ...validSkill, providerBaseUrl: "" }).success, true);
  assert.equal(skillWriteSchema.safeParse({ ...validSkill, serviceConnectorUrls: [] }).success, true);
  assert.equal(skillWriteSchema.safeParse({ ...validSkill, serviceConnectorUrls: ["http://insecure.example"] }).success, false);
});

test("update schema is partial", () => {
  assert.equal(skillUpdateSchema.safeParse({ name: "ชื่อใหม่ยาวพอ" }).success, true);
});

test("slugify", () => {
  assert.equal(slugify("Invoice  Summary!"), "invoice-summary");
});
