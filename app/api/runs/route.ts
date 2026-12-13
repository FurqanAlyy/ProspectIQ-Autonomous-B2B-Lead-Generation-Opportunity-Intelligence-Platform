import { requestUser } from "@/lib/auth/server";
import { createRunSchema } from "@/lib/contracts";
import { missingConfiguration, AppError } from "@/lib/config";
import { createRun, recoverAbandonedRuns } from "@/lib/db/repository";
import { json, apiError, boundedBody, sameOrigin } from "@/lib/api";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const result = createRunSchema.safeParse(await boundedBody(request));
    if (!result.success)
      return json(
        {
          error: "Check your customer profile.",
          fields: result.error.flatten(),
        },
        400,
      );
    if (missingConfiguration().length)
      throw new AppError(
        "SETUP_REQUIRED",
        "Live research is not configured yet. Add the required server settings and start the worker.",
        503,
      );
    const user = await requestUser(request);
    await recoverAbandonedRuns();
    const { run, created } = await createRun(
      result.data.requestKey,
      result.data.icp,
      user._id,
    );
    return json({ id: run._id, status: run.status }, created ? 202 : 200);
  } catch (error) {
    return apiError(error);
  }
}
