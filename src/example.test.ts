import { expect, it } from "vitest";
import { exampleData } from "./example";

it("provides twelve fictional categories in three groups with complete monthly data", () => {
  expect(exampleData.records).toHaveLength(12);
  expect(new Set(exampleData.records.map((record) => record.group)).size).toBe(3);
  expect(new Set(exampleData.records.map((record) => record.id)).size).toBe(12);
  expect(exampleData.records.every((record) => record.id.startsWith("example-"))).toBe(true);
  expect(exampleData.partialYears).toEqual([]);
  for (const record of exampleData.records)
    for (const values of Object.values(record.values)) {
      expect(values).toHaveLength(12);
      expect(values.every(Number.isSafeInteger)).toBe(true);
    }
  expect(exampleData.years.map((year) => exampleData.records.reduce((sum, record) => sum + (record.values[year] || []).reduce((subtotal, value) => subtotal + value, 0), 0)))
    .toEqual([31470000, 39840000, 36900000, 46240000, 45540000]);
});

it("includes seasonal spending, irregular projects, a new category and a zero year", () => {
  const record = (id: string) => exampleData.records.find((item) => item.id === `example-${id}`)!;
  expect(record("education").values[2022]).toBeUndefined();
  expect(record("education").values[2023].reduce((sum, value) => sum + value, 0)).toBe(1200000);
  expect(record("emergency").values[2023].every((value) => value === 0)).toBe(true);
  expect(record("travel").values[2025][6]).toBeGreaterThan(record("travel").values[2025][0] * 5);
  expect(record("projects").values[2025].filter((value) => value > 0)).toHaveLength(2);
});
