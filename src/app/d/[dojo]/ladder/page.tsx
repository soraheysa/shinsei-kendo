import { LadderView } from "./LadderView";

export default async function Ladder({ params }: { params: Promise<{ dojo: string }> }) {
  const { dojo } = await params;
  return <LadderView dojo={dojo} />;
}
