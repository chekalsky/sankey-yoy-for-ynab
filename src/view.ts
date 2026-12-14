export type SavedView = {
  level: "groups" | "categories";
  display: "amounts" | "percent";
  selectedIds: string[];
  allCategories: boolean;
  years: number[];
  availableYears: number[];
  comparison?: { from: number; to: number };
};
export function restoreView(
  raw: Partial<SavedView> | null,
  ids: string[],
  years: number[],
) {
  const selected = Array.isArray(raw?.selectedIds)
    ? raw.selectedIds.filter((id) => typeof id === "string" && ids.includes(id))
    : ids;
  const shown = Array.isArray(raw?.years)
    ? raw.years.filter((y) => years.includes(y))
    : years;
  const previousYears = Array.isArray(raw?.availableYears)
    ? raw.availableYears
    : [];
  const allYears =
    previousYears.length > 0 &&
    Array.isArray(raw?.years) &&
    previousYears.every((y) => raw.years!.includes(y));
  return {
    level:
      raw?.level === "categories"
        ? ("categories" as const)
        : ("groups" as const),
    display:
      raw?.display === "percent" ? ("percent" as const) : ("amounts" as const),
    selectedIds: raw?.allCategories ? ids : selected,
    years: allYears ? years : shown,
  };
}
