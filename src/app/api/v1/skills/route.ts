import type { NextRequest } from "next/server";
import { defaultLocale } from "@/i18n/config";
import { listSkillCards } from "@/lib/skills/store";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? undefined;
  const { source, skills } = await listSkillCards(q);
  const origin = request.nextUrl.origin;
  return Response.json({
    source,
    skills: skills.map((s) => ({
      slug: s.slug,
      name: s.name,
      description: s.description,
      organization: s.organization,
      model: s.model,
      runMode: s.liveReady ? "live" : "simulated",
      endpointPath: s.endpointPath,
      endpoint: new URL(s.endpointPath, origin).href,
      page: new URL(`/${defaultLocale}/skills/${s.slug}`, origin).href,
      pageEn: new URL(`/en/skills/${s.slug}`, origin).href,
    })),
  });
}
