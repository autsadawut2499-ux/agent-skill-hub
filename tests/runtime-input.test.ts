import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRuntimeFileContent, runtimeExecutionInput } from "./fixtures/runtime-input";

describe("runtime input parsing", () => {
  it("parses JSON objects", () => {
    const parsed = parseRuntimeFileContent("sample.json", '{"query":"valves","country":"TH"}');
    assert.deepEqual(parsed.inputData, { query: "valves", country: "TH" });
  });

  it("parses CSV into rows", () => {
    const parsed = parseRuntimeFileContent("companies.csv", "name,city\nAcme,Bangkok\nBeta,Chiang Mai\n");
    assert.deepEqual(parsed.inputData, {
      rows: [
        { name: "Acme", city: "Bangkok" },
        { name: "Beta", city: "Chiang Mai" },
      ],
    });
  });

  it("wraps plain text", () => {
    const parsed = parseRuntimeFileContent("notes.txt", "find SME suppliers");
    assert.deepEqual(parsed.inputData, { text: "find SME suppliers" });
  });

  it("builds execution input from raw JSON text", () => {
    assert.deepEqual(runtimeExecutionInput('{"q":"x"}', {}), { q: "x" });
    assert.deepEqual(runtimeExecutionInput("hello", {}), { text: "hello" });
  });
});
