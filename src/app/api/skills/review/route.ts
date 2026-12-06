import { reviewSkill } from "@/lib/review";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, stage: "validation", issues: [{ path: "(root)", message: "body ต้องเป็น JSON" }] }, { status: 400 });
  }
  const result = await reviewSkill(body);
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
