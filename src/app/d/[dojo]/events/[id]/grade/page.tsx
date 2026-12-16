import { redirect } from "next/navigation";

/** Grading moved to its own section (Sò, 2026-12-16): /d/[dojo]/grading/[id]. Old links land there. */
export default async function OldGrade({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  redirect(`/d/${dojo}/grading/${id}`);
}
