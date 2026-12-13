import { requestUser, assertRunOwner } from "@/lib/auth/server";
import { z } from "zod";
import { getRunView } from "@/lib/db/repository";
import { json, apiError } from "@/lib/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success)
      return json({ error: "Run not found." }, 404);
    const user = await requestUser(_request);
    await assertRunOwner(id, user._id);
    const view = await getRunView(id);
    return view ? json(view) : json({ error: "Run not found." }, 404);
  } catch (error) {
    return apiError(error);
  }
}
