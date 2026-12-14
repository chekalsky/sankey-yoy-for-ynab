import type { ChartData } from "./data";

const years = [2021, 2022, 2023, 2024, 2025];
const even = Array(12).fill(1);
const winter = [1.5, 1.4, 1.2, 1, 0.8, 0.7, 0.6, 0.6, 0.8, 1, 1.2, 1.5];
const holidays = [0.2, 0.2, 0.4, 0.7, 1, 1.2, 2.4, 2.2, 0.7, 0.5, 0.4, 1.1];
const gifts = [0.6, 0.5, 0.7, 0.9, 1, 1.1, 0.7, 0.8, 1, 0.9, 1.2, 2.6];
const projects = [0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0];

function monthly(euros: number, weights: number[]) {
  const total = euros * 1000;
  const weight = weights.reduce((sum, value) => sum + value, 0);
  const values = weights.map((value) => Math.floor(total * value / weight));
  values[11] += total - values.reduce((sum, value) => sum + value, 0);
  return values;
}

// Invented names, IDs and amounts; no records are copied from a real plan.
const categories: { id: string; name: string; group: string; annual: (number | null)[]; weights?: number[] }[] = [
  { id: "housing", name: "🏠 Housing", group: "🏡 Everyday living", annual: [12600, 13800, 14400, 15000, 15600] },
  { id: "groceries", name: "🛒 Groceries", group: "🏡 Everyday living", annual: [3600, 4200, 4550, 4680, 4920] },
  { id: "utilities", name: "💡 Utilities", group: "🏡 Everyday living", annual: [1320, 1980, 1680, 1500, 1620], weights: winter },
  { id: "transport", name: "🚲 Transport", group: "🏡 Everyday living", annual: [1800, 1500, 2400, 1980, 1680] },
  { id: "dining", name: "🍽️ Eating out", group: "🌿 Life & leisure", annual: [2000, 1440, 2040, 1680, 2280] },
  { id: "family", name: "🎁 Family & gifts", group: "🌿 Life & leisure", annual: [1000, 1320, 1680, 2100, 1440], weights: gifts },
  { id: "hobbies", name: "🎨 Hobbies", group: "🌿 Life & leisure", annual: [750, 1800, 850, 2800, 1200] },
  { id: "travel", name: "✈️ Travel", group: "🌿 Life & leisure", annual: [1800, 3600, 2400, 5400, 4200], weights: holidays },
  { id: "emergency", name: "🛟 Emergency fund", group: "🌱 Savings & goals", annual: [3600, 1800, 0, 1200, 2400] },
  { id: "education", name: "📚 Education fund", group: "🌱 Savings & goals", annual: [null, null, 1200, 1500, 1800] },
  { id: "projects", name: "🛠️ Home projects", group: "🌱 Savings & goals", annual: [600, 4800, 900, 2400, 1200], weights: projects },
  { id: "saving", name: "🌱 Long-term savings", group: "🌱 Savings & goals", annual: [2400, 3600, 4800, 6000, 7200] },
];

export const exampleData: ChartData = {
  years,
  partialYears: [],
  currency: "EUR",
  digits: 2,
  records: categories.map(({ id, name, group, annual, weights = even }) => ({
    id: `example-${id}`,
    name,
    group,
    values: Object.fromEntries(years.flatMap((year, index) => annual[index] === null ? [] : [[year, monthly(annual[index]!, weights)]])),
  })),
};
