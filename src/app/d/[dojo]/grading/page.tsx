import { redirect } from "next/navigation";

/** Grading moved into the Admin Panel (Sò, 2026-12-17). */
export default async function OldGrading({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  redirect(`/d/${dojo}/admin/grading`);
}
