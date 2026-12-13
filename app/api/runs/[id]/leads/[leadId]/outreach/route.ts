import { requestUser, assertRunOwner } from "@/lib/auth/server";
import { z } from "zod";
import { apiError, json, sameOrigin } from "@/lib/api";
import { generateOutreachDraft } from "@/lib/db/repository";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; leadId: string }> },
) {
  try {
    sameOrigin(request);
    const { id, leadId } = await context.params;
    if (
      ![id, leadId].every((value) => z.string().uuid().safeParse(value).success)
    )
      return json({ error: "Lead not found." }, 404);
    const user = await requestUser(request);
    await assertRunOwner(id, user._id);
    const result = await generateOutreachDraft(id, leadId);
    return json(result, result.created ? 201 : 200);
  } catch (error) {
    return apiError(error);
  }
}
