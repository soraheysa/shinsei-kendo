import { redirect } from "next/navigation";

/** Tasks became Quests (2026-12-04). */
export default async function Tasks({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  redirect(`/d/${dojo}/quests`);
}
