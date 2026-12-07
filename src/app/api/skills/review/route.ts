import { defaultLocale, getDictionary, isLocale } from "@/i18n";
import { reviewSkill } from "@/lib/review";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const locale = defaultLocale;
    return Response.json(
      { ok: false, stage: "validation", issues: [{ path: "(root)", message: getDictionary(locale).create.reviewBodyInvalid }] },
      { status: 400 },
    );
  }
  const locale =
    body && typeof body === "object" && "locale" in body && typeof (body as { locale?: unknown }).locale === "string" && isLocale((body as { locale: string }).locale)
      ? (body as { locale: "th" | "en" }).locale
      : defaultLocale;
  const result = await reviewSkill(body, { locale });
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
