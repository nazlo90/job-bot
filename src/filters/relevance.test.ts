import { describe, expect, test } from "bun:test";
import type { Job } from "../types";
import { isLocationOk, keywordFilter } from "./relevance";

const job = (over: Partial<Job>): Job => ({
  url: "https://example.com/job",
  title: "Senior Engineer",
  company: "Acme",
  location: "Remote",
  salary: "",
  description: "",
  source: "Greenhouse",
  ...over,
});

const linkedin = (title: string, location: string) =>
  job({ title, location: `Remote (${location})`, source: "LinkedIn" });

describe("AI application roles", () => {
  test.each([
    "Senior AI Engineer",
    "Applied AI Engineer",
    "Senior LLM Engineer",
    "Agentic Systems Engineer",
    "Generative AI Developer",
    "GenAI Full-Stack Engineer",
  ])("%s passes", (title) => {
    expect(keywordFilter(job({ title, source: "Djinni" }))).toEqual({ pass: true });
  });

  test.each([
    "Data Scientist",
    "Machine Learning Researcher",
    "Research Scientist, LLMs",
    "MLOps Engineer",
    "Senior ML Engineer",
    "Machine Learning Engineer",
  ])("%s is blocked", (title) => {
    expect(keywordFilter(job({ title, source: "Djinni" })).pass).toBe(false);
  });
});

describe("LinkedIn location", () => {
  test.each([
    "Ukraine",
    "Lviv, Lviv Oblast, Ukraine",
    "European Union",
    "Europe",
    "EMEA",
    "Eastern Europe",
    "Worldwide",
  ])("Remote (%s) passes", (loc) => {
    expect(isLocationOk(linkedin("Senior Angular Developer", loc))).toBe(true);
  });

  test.each(["Madrid, Spain", "Tampa, FL", "United States", "Paris, Île-de-France, France"])(
    "Remote (%s) is dropped",
    (loc) => {
      expect(isLocationOk(linkedin("Senior Angular Developer", loc))).toBe(false);
    }
  );

  test("bare Remote is dropped", () => {
    expect(isLocationOk(job({ title: "Senior Angular Developer", source: "LinkedIn" }))).toBe(false);
  });

  test("cet needs a word boundary", () => {
    expect(isLocationOk(linkedin("Senior Facet Engineer", "Madrid, Spain"))).toBe(false);
    expect(isLocationOk(linkedin("Senior Angular Developer (CET hours)", "Madrid, Spain"))).toBe(true);
  });

  test("DOU/Djinni stay trusted; other sources keep the old rule", () => {
    expect(isLocationOk(job({ location: "Madrid", source: "Djinni" }))).toBe(true);
    expect(isLocationOk(job({ location: "Remote (Madrid, Spain)", source: "Greenhouse" }))).toBe(true);
  });
});
