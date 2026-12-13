import { NextResponse } from "next/server";
import { sameOrigin, boundedBody, apiError, json } from "@/lib/api";
import {
  loginSchema,
  signupSchema,
  SESSION_COOKIE,
} from "@/lib/auth/contracts";
import { authenticate, revokeSession } from "@/lib/auth/service";
import { requestToken } from "@/lib/auth/server";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    sameOrigin(request);
    const { action } = await params;
    if (!["login", "signup", "logout"].includes(action))
      return json({ error: "Not found." }, 404);
    if (action === "logout") {
      await revokeSession(requestToken(request));
      const response = NextResponse.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
      response.cookies.set(SESSION_COOKIE, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
      return response;
    }
    const parsed = (action === "signup" ? signupSchema : loginSchema).safeParse(
      await boundedBody(request),
    );
    if (!parsed.success)
      return json(
        {
          error: "Check the highlighted fields.",
          fields: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    const result = await authenticate(
      action as "login" | "signup",
      parsed.data,
    );
    await revokeSession(requestToken(request));
    const response = NextResponse.json(
      { user: result.user, redirect: "/dashboard" },
      {
        status: action === "signup" ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
    response.cookies.set(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });
    return response;
  } catch (error) {
    return apiError(error);
  }
}
