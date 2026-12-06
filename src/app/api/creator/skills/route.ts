import type { NextRequest } from "next/server";
import { isDbConfigured } from "@/db";
import { findCreator, listCreatorSkills } from "@/lib/skills/repository";

// A creator's own cards (X-Creator-Key) with connection and run counts. Demo mode has none.
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  if (!isDbConfigured()) return Response.json({ source: "demo", skills: [] }, { headers });
  try {
    const userId = await findCreator(request.headers.get("x-creator-key"));
    if (!userId) return Response.json({ error: "unknown_creator" }, { status: 401, headers });
    return Response.json({ source: "database", skills: await listCreatorSkills(userId) }, { headers });
  } catch (error) {
    console.error("Could not list creator skills", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
