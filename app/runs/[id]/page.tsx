import { requirePageUser, assertRunOwner } from "@/lib/auth/server";
import { notFound } from "next/navigation";
import { RunResults } from "@/components/run-results";
export default async function RunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requirePageUser();
  try {
    await assertRunOwner(id, user._id);
  } catch {
    notFound();
  }
  return <RunResults id={id} />;
}
