import { redirect } from "next/navigation";

/** Grading lives in the Admin Panel (Sò, 2026-12-17): /d/[dojo]/admin/grading/[id]. Old links land there. */
export default async function OldGrade({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  redirect(`/d/${dojo}/admin/grading/${id}`);
}
