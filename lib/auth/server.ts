import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findSession } from "./service";
import { SESSION_COOKIE } from "./contracts";
import { AppError } from "../config";
import { collections } from "../db/repository";
export function requestToken(request: Request) {
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
}
export async function requestUser(request: Request) {
  const user = await findSession(requestToken(request));
  if (!user) throw new AppError("AUTH_REQUIRED", "Log in to continue.", 401);
  return user;
}
export async function pageUser() {
  return findSession((await cookies()).get(SESSION_COOKIE)?.value);
}
export async function requirePageUser() {
  const user = await pageUser();
  if (!user) redirect("/login");
  return user;
}
export async function assertRunOwner(runId: string, userId: string) {
  if (
    !(await (await collections()).runs.findOne({ _id: runId, ownerId: userId }))
  )
    throw new AppError("RUN_NOT_FOUND", "Research not found.", 404);
}
