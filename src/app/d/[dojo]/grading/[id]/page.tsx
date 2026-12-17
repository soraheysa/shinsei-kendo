import { redirect } from "next/navigation";

/** Grading moved into the Admin Panel (Sò, 2026-12-17). */
export default async function OldGradingSheet({ params }: { params: Promise<{ dojo: string; id: string }> }) {
  const { dojo, id } = await params;
  redirect(`/d/${dojo}/admin/grading/${id}`);
}
