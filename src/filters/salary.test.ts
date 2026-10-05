import { describe, expect, test } from "bun:test";
import { parseMonthlyUsd as p } from "./salary";

describe("parseMonthlyUsd", () => {
  test.each([
    ["$3,000 - $4,500", 4500],
    ["$2500-3500", 3500],
    ["від 2500$", 2500],
    ["3000-4000 USD", 4000],
    ["€60,000 - €80,000 per year", 7200],
    ["$40/hr", 6400],
    ["₹12 LPA", 1200],
    ["₹8,00,000 per annum", 800],
    ["120 000 грн", 2880],
    ["$120k-150k", 12500],
  ])("%s", (input, expected) => {
    expect(p(input)).toBeCloseTo(expected, -1);
  });

  test("free text needs salary context and ignores $10M", () => {
    expect(p("We raised $10M from investors.", true)).toBeNull();
    expect(p("We raised $10M from investors. Salary $5000/month", true)).toBe(5000);
  });
});
