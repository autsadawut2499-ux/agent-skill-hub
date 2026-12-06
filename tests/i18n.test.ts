import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { defaultLocale, getDictionary, localePath } from "../src/i18n";
import en from "../src/i18n/dictionaries/en";
import th from "../src/i18n/dictionaries/th";
import { proxy } from "../src/proxy";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

describe("i18n", () => {
  it("defaults to Thai", () => {
    assert.equal(defaultLocale, "th");
    assert.equal(getDictionary("xx"), th);
    assert.equal(getDictionary("en"), en);
  });

  it("has the same non-empty keys in both dictionaries", () => {
    assert.deepEqual(keys(en).sort(), keys(th).sort());
    for (const dict of [th, en]) {
      for (const key of keys(dict)) {
        const value = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], dict);
        assert.ok(typeof value === "string" && value.length > 0, key);
      }
    }
  });

  it("builds locale paths", () => {
    assert.equal(localePath("th"), "/th");
    assert.equal(localePath("en", "/agent"), "/en/agent");
  });
});

describe("proxy", () => {
  const redirect = (path: string, headers: Record<string, string> = {}) =>
    proxy(new NextRequest(`http://localhost${path}`, { headers }))?.headers.get("location");

  it("redirects unprefixed pages to Thai by default", () => {
    assert.equal(redirect("/"), "http://localhost/th");
    assert.equal(redirect("/agent?x=1"), "http://localhost/th/agent?x=1");
  });

  it("honours the cookie, then Accept-Language", () => {
    assert.equal(redirect("/settings", { cookie: "NEXT_LOCALE=en" }), "http://localhost/en/settings");
    assert.equal(redirect("/", { "accept-language": "en-US,en;q=0.9,th;q=0.5" }), "http://localhost/en");
    assert.equal(redirect("/", { "accept-language": "fr,de;q=0.8" }), "http://localhost/th");
  });

  it("leaves prefixed paths alone", () => {
    assert.equal(proxy(new NextRequest("http://localhost/en/skills/a")), undefined);
  });
});
