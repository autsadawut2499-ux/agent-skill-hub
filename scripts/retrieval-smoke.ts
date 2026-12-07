/**
 * Real live retrieval smoke test (no fabricated companies).
 *
 * Usage:
 *   npx tsx --conditions=react-server scripts/retrieval-smoke.ts "industrial valves" Thailand
 *
 * Requires at least one of: BRAVE_SEARCH_API_KEY, SERPER_API_KEY, TAVILY_API_KEY,
 * CRUNCHBASE_API_KEY, or SME_ONE_ID_API_KEY + SME_ONE_ID_BASE_URL.
 */
import "dotenv/config";
import { searchSmeCompanies, SME_SOURCES, webSearchConfig } from "../src/lib/retrieval";

async function main() {
  const query = process.argv[2]?.trim() || "";
  const country = process.argv[3]?.trim();
  if (!query) {
    console.error('Usage: npx tsx --conditions=react-server scripts/retrieval-smoke.ts "<query>" [country]');
    process.exit(2);
  }

  console.log("Sources:", SME_SOURCES.map((s) => s.id).join(", "));
  console.log("Web search:", webSearchConfig() ? "configured" : "missing");
  console.log("Crunchbase:", process.env.CRUNCHBASE_API_KEY ? "configured" : "missing");
  console.log("SME ONE ID:", process.env.SME_ONE_ID_API_KEY && process.env.SME_ONE_ID_BASE_URL ? "configured" : "missing");
  console.log("---");

  const result = await searchSmeCompanies({ query, country, limitPerSource: 3 });
  console.log(JSON.stringify(result, null, 2));

  if (!result.attempted) {
    console.error("\nBLOCKER: no live adapters ran. Set WEB_SEARCH and/or source API keys in .env");
    process.exit(1);
  }
  if (result.companies.length === 0) {
    console.error("\nLive adapters ran but returned 0 companies (see source statuses). Not inventing data.");
    process.exit(1);
  }
  console.error(`\nOK: ${result.companies.length} real hit(s)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
