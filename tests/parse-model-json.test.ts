import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJsonObject, parseModelJson, repairModelJson } from "../src/lib/runs/parse-model-json";

describe("parseModelJson", () => {
  it("parses fenced JSON with a summary/data wrapper", () => {
    const raw = '```json\n{"summary":"ok","data":{"ranked_smes":[]}}\n```';
    const parsed = parseModelJson(raw) as { summary: string; data: { ranked_smes: unknown[] } };
    assert.equal(parsed.summary, "ok");
    assert.deepEqual(parsed.data.ranked_smes, []);
  });

  it("repairs trailing commas in arrays (model array-element error)", () => {
    const broken = `{
  "summary": "top matches",
  "data": {
    "ranked_smes": [
      {"company_name": "A", "rank": 1},
      {"company_name": "B", "rank": 2},
    ]
  }
}`;
    assert.throws(() => JSON.parse(broken));
    const parsed = parseModelJson(broken) as {
      summary: string;
      data: { ranked_smes: { company_name: string }[] };
    };
    assert.equal(parsed.summary, "top matches");
    assert.equal(parsed.data.ranked_smes.length, 2);
    assert.equal(parsed.data.ranked_smes[1]?.company_name, "B");
  });

  it("extracts the first object when prose surrounds it", () => {
    const raw = 'Here is the result:\n{"summary":"x","data":{"n":1}}\nThanks.';
    assert.equal(extractJsonObject(raw), '{"summary":"x","data":{"n":1}}');
    const parsed = parseModelJson(raw) as { data: { n: number } };
    assert.equal(parsed.data.n, 1);
  });

  it("strips trailing commas via repairModelJson", () => {
    assert.equal(repairModelJson('{"a":[1,2,]}'), '{"a":[1,2]}');
  });
});
