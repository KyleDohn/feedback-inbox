import { SuggestionView } from "./suggestion-view";

export default async function SuggestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SuggestionView id={id} />;
}
