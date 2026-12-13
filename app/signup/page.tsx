import { redirect } from "next/navigation";
import { pageUser } from "@/lib/auth/server";
import { AuthShell } from "@/components/auth-shell";
export const metadata = { title: "Create an account — ProspectIQ" };
export default async function Signup() {
  if (await pageUser()) redirect("/dashboard");
  return <AuthShell mode="signup" />;
}
