import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { decryptAiKey, encryptAiKey } from "../src/lib/crypto/ai-key";
import { generateAgentKey, readBearerToken, verifyAgentKey } from "../src/lib/crypto/agent-key";

const secret = randomBytes(32).toString("base64");

test("AI key round-trips and only exposes a 4-char hint", () => {
  const { ciphertext, hint } = encryptAiKey("sk-live-1234567890abcd", "skill:1", secret);
  assert.equal(hint, "abcd");
  assert.ok(!ciphertext.includes("sk-live"));
  assert.equal(decryptAiKey(ciphertext, "skill:1", secret), "sk-live-1234567890abcd");
});

test("AI key ciphertext fails for another skill, another secret or tampering", () => {
  const { ciphertext } = encryptAiKey("sk-live-1234567890abcd", "skill:1", secret);
  assert.throws(() => decryptAiKey(ciphertext, "skill:2", secret));
  assert.throws(() => decryptAiKey(ciphertext, "skill:1", randomBytes(32).toString("base64")));
  const parts = ciphertext.split(".");
  parts[2] = Buffer.from("tampered").toString("base64url");
  assert.throws(() => decryptAiKey(parts.join("."), "skill:1", secret));
});

test("rejects a secret that is not 32 bytes", () => {
  assert.throws(() => encryptAiKey("x", "c", Buffer.from("short").toString("base64")));
});

test("agent key is hashed one-way and verified", () => {
  const { key, hash } = generateAgentKey();
  assert.ok(key.startsWith("ash_"));
  assert.ok(hash.startsWith("sha256:") && !hash.includes(key));
  assert.ok(verifyAgentKey(key, hash));
  assert.ok(!verifyAgentKey(generateAgentKey().key, hash));
  assert.equal(readBearerToken(`Bearer ${key}`), key);
  assert.equal(readBearerToken("Bearer sk-other"), null);
});
