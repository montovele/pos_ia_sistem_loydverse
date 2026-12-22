export type LocalAiAvailability = "checking" | "connected" | "unavailable";

const aiRelatedViews = new Set(["integrations", "backoffice-ai", "forecasts"]);

export function isAiRelatedView(view: string) {
  return aiRelatedViews.has(view);
}

export function canOpenView(view: string, availability: LocalAiAvailability) {
  return !isAiRelatedView(view) || availability === "connected";
}

export function canShowBackOfficePage(pageId: string, availability: LocalAiAvailability) {
  return pageId !== "production-engine" || availability === "connected";
}
