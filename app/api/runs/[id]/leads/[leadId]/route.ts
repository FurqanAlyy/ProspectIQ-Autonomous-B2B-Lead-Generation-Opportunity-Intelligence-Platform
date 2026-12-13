import { requestUser, assertRunOwner } from "@/lib/auth/server";
import { z } from "zod";
import { getRunView } from "@/lib/db/repository";
import { json, apiError } from "@/lib/api";
export const runtime = "nodejs";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; leadId: string }> },
) {
  try {
    const { id, leadId } = await context.params;
    if (
      ![id, leadId].every((value) => z.string().uuid().safeParse(value).success)
    )
      return json({ error: "Lead not found." }, 404);
    const user = await requestUser(_request);
    await assertRunOwner(id, user._id);
    const view = await getRunView(id);
    const lead = view?.leads.find((item) => item._id === leadId);
    return lead && view
      ? json({
          lead,
          criteria: view.run.criteria,
          sources: view.sources.filter((source) => source.leadId === leadId),
        })
      : json({ error: "Lead not found." }, 404);
  } catch (error) {
    return apiError(error);
  }
}
