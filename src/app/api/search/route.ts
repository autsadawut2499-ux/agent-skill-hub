import type { NextRequest } from "next/server";
import { listSkillCards } from "@/lib/skills/store";

export type SearchHit = {
  kind: "card" | "creator";
  slug: string;
  name: string;
  organization: string;
  description: string;
};

/** Header Search (Ctrl+K): find published cards and creators/organizations. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 120) ?? "";
  const { source, skills } = await listSkillCards(q || undefined, 40);

  const cardHits: SearchHit[] = skills.map((s) => ({
    kind: "card",
    slug: s.slug,
    name: s.name,
    organization: s.organization,
    description: s.description,
  }));

  const needle = q.toLowerCase();
  const creatorMap = new Map<string, SearchHit>();
  for (const s of skills) {
    const org = s.organization.trim();
    if (!org) continue;
    if (needle && !org.toLowerCase().includes(needle)) continue;
    const key = org.toLowerCase();
    if (creatorMap.has(key)) continue;
    creatorMap.set(key, {
      kind: "creator",
      slug: s.slug,
      name: org,
      organization: org,
      description: s.name,
    });
  }

  const results = [...cardHits, ...creatorMap.values()].slice(0, 30);
  return Response.json({ source, query: q, results }, { headers: { "Cache-Control": "no-store" } });
}
