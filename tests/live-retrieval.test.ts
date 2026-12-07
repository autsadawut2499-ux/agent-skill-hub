import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractUrls, skillNeedsLiveRetrieval, gatherLiveRetrieval } from "../src/lib/retrieval";

describe("workflow live retrieval", () => {
  it("extracts URLs from workflow text", () => {
    const urls = extractUrls("1. Open https://www.thomasnet.com/search\n2. Also check http://example.com/a.");
    assert.deepEqual(urls, ["https://www.thomasnet.com/search", "http://example.com/a"]);
  });

  it("detects live retrieval need from workflow wording", () => {
    assert.equal(skillNeedsLiveRetrieval("Search Kompass for suppliers"), true);
    assert.equal(skillNeedsLiveRetrieval("Fetch https://ec21.com/product and rank"), true);
    assert.equal(skillNeedsLiveRetrieval("Summarize the pasted invoice text"), false);
  });

  it("fetches real URLs when provided (mocked network)", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("example.com")) {
        return new Response("<html><title>Example Co</title><body><p>Real page about valves</p></body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      return new Response("nope", { status: 404 });
    };
    const ctx = await gatherLiveRetrieval(
      "Open https://example.com/company and evaluate suppliers",
      { query: "valves" },
      { fetchImpl },
    );
    assert.equal(ctx.needed, true);
    assert.equal(ctx.pages.length, 1);
    assert.equal(ctx.pages[0]?.ok, true);
    assert.equal(ctx.pages[0]?.title, "Example Co");
    assert.match(ctx.pages[0]?.text ?? "", /Real page about valves/);
    assert.match(ctx.evidence, /Live retrieval evidence/);
  });

  it("fetches Service Connector links even when workflow text has no URL", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response("<html><title>Connector Source</title><body>live feed</body></html>", { status: 200 });
    const ctx = await gatherLiveRetrieval("Rank suppliers from the configured connector", { query: "valves" }, {
      fetchImpl,
      credentials: { connectorUrls: ["https://connector.example/feed"], connectorApiKeys: [] },
    });
    assert.equal(ctx.needed, true);
    assert.equal(ctx.pages[0]?.ok, true);
    assert.equal(ctx.pages[0]?.url, "https://connector.example/feed");
  });
});
