import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  connectorUrlsFromStored,
  connectorsReadyToSave,
  emptyConnectorRow,
  isBlankConnectorRow,
  isCompleteConnectorRow,
  isValidConnectorUrl,
} from "../src/lib/retrieval/service-connectors";
import {
  applyConnectorApiKeys,
  buildOwnerConnectorRows,
  classifyConnectorKind,
  resolveServiceCredentials,
  type ResolvedServiceCredentials,
} from "../src/lib/retrieval/resolve-credentials";

describe("service connector catalog", () => {
  it("starts with one blank row for link, provider, and API key", () => {
    const row = emptyConnectorRow();
    assert.equal(row.url, "");
    assert.equal(row.providerName, "");
    assert.equal(row.apiKey, "");
    assert.equal(isBlankConnectorRow(row), true);
  });

  it("allows all-blank rows (no external API) and requires complete rows when filled", () => {
    assert.equal(isValidConnectorUrl("https://example.com/api"), true);
    assert.deepEqual(connectorsReadyToSave([{ url: "", providerName: "", apiKey: "" }]), []);
    assert.deepEqual(
      connectorsReadyToSave([{ url: "https://example.com/a", providerName: "Acme", apiKey: "k1" }]),
      [{ url: "https://example.com/a", providerName: "Acme", apiKey: "k1" }],
    );
    assert.equal(connectorsReadyToSave([{ url: "https://ok.com", providerName: "Acme", apiKey: "" }]), null);
    assert.equal(isCompleteConnectorRow({ url: "https://example.com", providerName: "Acme", apiKey: "secret" }), true);
  });

  it("reads stored connector URLs for live retrieval and public cards", () => {
    assert.deepEqual(
      connectorUrlsFromStored([
        { url: "https://a.example", providerName: "A", apiKeyCiphertext: "x", apiKeyHint: "1234" },
        { url: "https://b.example", providerName: "B", apiKeyCiphertext: "y", apiKeyHint: "5678" },
      ]),
      ["https://a.example", "https://b.example"],
    );
  });
});

describe("resolveServiceCredentials", () => {
  it("uses database connector URLs first and falls back to env search keys", () => {
    const resolved = resolveServiceCredentials(
      [{ url: "https://source.example/feed", providerName: "Source", hasApiKey: true as const, apiKeyHint: "abcd" }],
      {
        ownerId: "u",
        workspaceKey: "_draft",
        decrypt: false,
        env: { BRAVE_SEARCH_API_KEY: "brave-test-key", CRUNCHBASE_API_KEY: "cb-key" } as unknown as NodeJS.ProcessEnv,
      },
    );
    assert.deepEqual(resolved.connectorUrls, ["https://source.example/feed"]);
    assert.equal(resolved.webSearch?.provider, "brave");
    assert.equal(resolved.webSearch?.source, "env");
  });

  it("classifies Serper / Crunchbase / SME ONE ID connector rows", () => {
    assert.equal(classifyConnectorKind("Serper", "https://google.serper.dev/search"), "serper");
    assert.equal(classifyConnectorKind("Crunchbase", "https://api.crunchbase.com/"), "crunchbase");
    assert.equal(classifyConnectorKind("SME ONE ID", "https://oneid.sme.go.th/api"), "sme_one_id");
    assert.equal(classifyConnectorKind("Other", "https://example.com"), null);
  });

  it("promotes Service Connector API keys into webSearch / crunchbase before env", () => {
    const out: ResolvedServiceCredentials = { connectorUrls: [], connectorApiKeys: [] };
    applyConnectorApiKeys(
      [
        { url: "https://google.serper.dev/search", providerName: "Serper", apiKey: "serper-db-key" },
        { url: "https://api.crunchbase.com/v4", providerName: "Crunchbase", apiKey: "cb-db-key" },
      ],
      out,
    );
    assert.equal(out.webSearch?.provider, "serper");
    assert.equal(out.webSearch?.apiKey, "serper-db-key");
    assert.equal(out.webSearch?.source, "database");
    assert.equal(out.crunchbaseApiKey?.apiKey, "cb-db-key");
    assert.equal(out.crunchbaseApiKey?.source, "database");
  });

  it("rebuilds owner connector rows from database, published URLs, and env keys", () => {
    const rows = buildOwnerConnectorRows({
      databaseRows: [{ url: "https://google.serper.dev/search", providerName: "Serper", apiKey: "db-serper" }],
      publishedUrls: ["https://api.crunchbase.com/"],
      env: { CRUNCHBASE_API_KEY: "env-cb", BRAVE_SEARCH_API_KEY: "env-brave" } as unknown as NodeJS.ProcessEnv,
    });
    const byProvider = Object.fromEntries(rows.map((r) => [r.providerName, r]));
    assert.equal(byProvider.Serper?.apiKey, "db-serper");
    assert.equal(byProvider.Serper?.source, "database");
    assert.equal(byProvider.Crunchbase?.apiKey, "env-cb");
    assert.equal(byProvider.Brave?.apiKey, "env-brave");
  });
});

