import type { NextRequest } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/db";
import { parseCreatorKey } from "@/lib/crypto/agent-key";
import { verifyEditUnlockToken } from "@/lib/crypto/edit-pin-unlock";
import { allowRun } from "@/lib/runs/rate-limit";
import { findCreator, getSkillEditPinStatus, verifySkillEditPin } from "@/lib/skills/repository";

const pinBody = z.object({
  pin: z.string().trim().regex(/^\d{6}$/).optional().or(z.literal("").transform(() => undefined)),
});

const headers = { "Cache-Control": "no-store" };

/**
 * Owner-only PIN gate status.
 * - unlockToken query: fast HMAC check (no DB) for the short bridge after a successful PIN verify.
 * - otherwise: whether this card has a PIN hash; legacy cards also get an unlockToken in one round-trip.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/creator/skills/[slug]/edit-pin">) {
  const { slug } = await ctx.params;
  const unlockToken = request.nextUrl.searchParams.get("unlockToken");

  // Fast path: validate a freshly issued unlock token without a database round-trip.
  if (unlockToken) {
    const userId = parseCreatorKey(request.headers.get("x-creator-key"));
    if (!userId) return Response.json({ error: "unknown_creator" }, { status: 401, headers });
    const ok = verifyEditUnlockToken(userId, slug, unlockToken);
    return Response.json({ ok, unlocked: ok }, { status: ok ? 200 : 403, headers });
  }

  if (!isDbConfigured()) return Response.json({ error: "unavailable" }, { status: 503, headers });
  const userId = await findCreator(request.headers.get("x-creator-key"));
  if (!userId) return Response.json({ error: "unknown_creator" }, { status: 401, headers });

  const status = await getSkillEditPinStatus(slug, userId);
  if (!status) return Response.json({ error: "not_found" }, { status: 404, headers });
  return Response.json(
    { ok: true, required: status.required, unlockToken: status.unlockToken },
    { headers },
  );
}

/**
 * Owner-only: verify the entered PIN against `skills.edit_pin_hash` in the database.
 * Returns a short-lived unlockToken for navigating to the edit page (never returns the PIN).
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/creator/skills/[slug]/edit-pin">) {
  const { slug } = await ctx.params;
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRun(`${client}:edit-pin`, 60)) return Response.json({ ok: false, error: "rate_limited" }, { status: 429, headers });
  if (!isDbConfigured()) return Response.json({ ok: false, error: "unavailable" }, { status: 503, headers });

  const userId = await findCreator(request.headers.get("x-creator-key"));
  if (!userId) return Response.json({ ok: false, error: "unknown_creator" }, { status: 401, headers });

  let pin = "";
  try {
    const raw = await request.json();
    const parsed = pinBody.safeParse(raw);
    if (!parsed.success) return Response.json({ ok: false, error: "invalid_edit_pin" }, { status: 422, headers });
    pin = parsed.data.pin ?? "";
  } catch {
    pin = "";
  }

  const result = await verifySkillEditPin(slug, userId, pin);
  if (!result.ok) {
    const status = result.error === "not_found" ? 404 : result.error === "wrong_edit_pin" ? 403 : 422;
    return Response.json({ ok: false, error: result.error }, { status, headers });
  }
  return Response.json(
    { ok: true, required: result.required, unlockToken: result.unlockToken, verifiedFromDatabase: true },
    { headers },
  );
}
