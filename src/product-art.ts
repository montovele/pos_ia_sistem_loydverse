export type ProductArtwork = "coffee" | "drinks" | "food" | "dessert" | "default";

export function productArtworkForCategory(category: string | null | undefined): ProductArtwork {
  const normalized = (category || "").trim().toLocaleLowerCase();
  if (normalized.includes("coffee") || normalized.includes("café") || normalized.includes("cafe")) {
    return "coffee";
  }
  if (normalized.includes("drink") || normalized.includes("bebida") || normalized.includes("jugo")) {
    return "drinks";
  }
  if (
    normalized.includes("dessert") ||
    normalized.includes("postre") ||
    normalized.includes("pastel") ||
    normalized.includes("repost")
  ) {
    return "dessert";
  }
  if (
    normalized.includes("food") ||
    normalized.includes("alimento") ||
    normalized.includes("comida") ||
    normalized.includes("pan")
  ) {
    return "food";
  }
  return "default";
}
