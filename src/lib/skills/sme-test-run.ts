/** Public Test Run Mode helpers for the Global SME Investment Discovery skill. */

export const SME_TEST_RUN_SLUG = "global-sme-investment-discovery-ranking-ai-agent";

export type PriorityWeights = {
  target_fit: number;
  geographic_alignment: number;
  growth_and_funding_signal: number;
  financial_and_scale_alignment: number;
};

/** Single user choice in Live Test Mode — growth / investment opportunity signal. */
export type SmeTestRunSelection = {
  growthSignal: string;
};

export type SmeSelectOption<T = string> = { value: T; labelTh: string; labelEn: string };

/** Balanced default weights (not shown in UI — no Ranking Weight Formula control). */
export const DEFAULT_SME_PRIORITY_WEIGHTS: PriorityWeights = {
  target_fit: 0.35,
  geographic_alignment: 0.15,
  growth_and_funding_signal: 0.3,
  financial_and_scale_alignment: 0.2,
};

/** Open scope — Test Run does not lock country or industry. */
const OPEN_REGION = "Global - All Regions";
const OPEN_INDUSTRY = "All High-Growth SMEs";

/**
 * Growth / investment opportunity signals — the only Live Test dropdown.
 * Labels are locale-split: Thai UI shows labelTh only, English UI shows labelEn only.
 */
export const SME_GROWTH_SIGNAL_OPTIONS: SmeSelectOption[] = [
  {
    value: "Looking for money or investors",
    labelTh: "หาเงินทุนหรือผู้ร่วมทุน",
    labelEn: "Looking for money or investors",
  },
  {
    value: "Expanding factories, branches, or production capacity",
    labelTh: "ขยายโรงงาน สาขา หรือกำลังการผลิต",
    labelEn: "Expanding factories, branches, or production capacity",
  },
  {
    value: "Launching new products or entering new markets",
    labelTh: "เปิดตัวสินค้าใหม่หรือขยายตลาด",
    labelEn: "Launching new products or entering new markets",
  },
  {
    value: "Hiring more staff or scaling up operations",
    labelTh: "ขยายทีมงานหรือสเกลการดำเนินงาน",
    labelEn: "Hiring more staff or scaling up operations",
  },
  {
    value: "Looking for business partners or joint ventures",
    labelTh: "หาพันธมิตรหรือร่วมทุน",
    labelEn: "Looking for business partners or joint ventures",
  },
  {
    value: "All growth and expansion signals combined",
    labelTh: "เอาทุกสัญญาณรวมกัน",
    labelEn: "All growth and expansion signals combined",
  },
];

export function defaultSmeTestRunSelection(): SmeTestRunSelection {
  return { growthSignal: SME_GROWTH_SIGNAL_OPTIONS[0]!.value };
}

export function isSmeTestRunSkill(slug: string, sample?: Record<string, unknown> | null): boolean {
  if (slug === SME_TEST_RUN_SLUG) return true;
  const contract = sample?.input_contract;
  return Boolean(contract && typeof contract === "object" && !Array.isArray(contract) && "investment_thesis" in (contract as object));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {};
}

/** Merge the single signal choice into the skill's sample / input_contract shape. */
export function buildSmeTestRunInput(
  sample: Record<string, unknown>,
  selection: SmeTestRunSelection,
): Record<string, unknown> {
  const base = structuredClone(sample);
  const skill = asRecord(base.skill);
  const executionPolicy = {
    ...asRecord(skill.execution_policy),
    top_k_results: 10,
    allow_mock_data: false,
    allow_fabricated_data: false,
    allow_simulated_mode: false,
    strict_real_execution: true,
    one_invocation_equals_top_10: true,
    fixed_directory_lock: false,
  };
  skill.execution_policy = executionPolicy;
  if (!skill.slug) skill.slug = "global-sme-investment-discovery";
  if (!skill.name) skill.name = "Global SME Investment Discovery";
  base.skill = skill;

  const weights = { ...DEFAULT_SME_PRIORITY_WEIGHTS };
  const contract = asRecord(base.input_contract);
  const thesis = asRecord(contract.investment_thesis);
  // Open geography / industry — do not lock the Test Run to a country.
  thesis.regions_or_countries = [OPEN_REGION];
  thesis.industries = [OPEN_INDUSTRY];
  thesis.growth_stage = "Any Stage";
  thesis.investor_or_expansion_needs = [selection.growthSignal];
  if (!thesis.special_conditions) thesis.special_conditions = [];
  if (!thesis.company_size_or_financials) {
    thesis.company_size_or_financials = { revenue_stage: null, employee_range: null };
  }
  contract.investment_thesis = thesis;
  contract.priority_weights = weights;
  contract.max_results = 10;
  contract.search_providers_enabled = ["serper"];
  base.input_contract = contract;

  const scoring = asRecord(base.scoring_and_filtering_criteria);
  scoring.priority_weights = weights;
  base.scoring_and_filtering_criteria = scoring;

  return base;
}

const SECRET_KEY = /(api[_-]?key|authorization|bearer|password|secret|token|ciphertext)/i;

/** Strip anything that looks like a secret before showing/downloading JSON. */
export function sanitizePublicPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizePublicPayload);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY.test(key)) continue;
    if (typeof child === "string" && /^(sk-|ash_|AIza|Bearer\s)/i.test(child.trim())) continue;
    out[key] = sanitizePublicPayload(child);
  }
  return out;
}

export type RankedSmeRow = {
  rank: number | null;
  company_name: string;
  match_score: number | null;
  summary: string;
  industry: string;
  country_or_region: string;
  funding_status_verification: string;
  growth_or_funding_signals_found: string[];
  source_urls: string[];
};

export function extractRankedSmes(data: Record<string, unknown>): RankedSmeRow[] {
  const nested = asRecord(data.output_contract);
  const raw = Array.isArray(data.ranked_smes)
    ? data.ranked_smes
    : Array.isArray(nested.ranked_smes)
      ? nested.ranked_smes
      : [];
  if (!raw.length) return [];
  return raw.slice(0, 10).map((item, index) => {
    const row = asRecord(item);
    const signals = Array.isArray(row.growth_or_funding_signals_found)
      ? row.growth_or_funding_signals_found.filter((s): s is string => typeof s === "string")
      : [];
    const urls = Array.isArray(row.source_urls) ? row.source_urls.filter((s): s is string => typeof s === "string") : [];
    const verification =
      typeof row.funding_status_verification === "string" && row.funding_status_verification.trim()
        ? row.funding_status_verification.trim()
        : "not_explicitly_verified";
    return {
      rank: typeof row.rank === "number" ? row.rank : index + 1,
      company_name: typeof row.company_name === "string" && row.company_name.trim() ? row.company_name : "—",
      match_score: typeof row.match_score === "number" ? row.match_score : null,
      summary: typeof row.summary === "string" ? row.summary : "",
      industry: typeof row.industry === "string" ? row.industry : "",
      country_or_region: typeof row.country_or_region === "string" ? row.country_or_region : "",
      funding_status_verification: verification.includes("verified_from_source")
        ? "verified_from_source"
        : "not_explicitly_verified",
      growth_or_funding_signals_found: signals,
      source_urls: urls,
    };
  });
}
