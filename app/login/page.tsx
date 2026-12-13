import { redirect } from "next/navigation";
import { pageUser } from "@/lib/auth/server";
import { AuthShell } from "@/components/auth-shell";
export const metadata = { title: "Log in — ProspectIQ" };
export default async function Login() {
  if (await pageUser()) redirect("/dashboard");
  return <AuthShell mode="login" />;
}
