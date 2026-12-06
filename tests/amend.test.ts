import { describe, expect, it } from "vitest";
import { amendPlan, refusesAmendment } from "../src/browser/amend.js";
import type { FillPlan } from "../src/forms/fields.js";

const field = (selector: string, label: string, key: string, value: string | null, optionLabel: string | null = null) => ({ id: selector, selector, kind: "select" as const, label, required: true, action: "fill" as const, key, value, optionLabel, confidence: 0.9, note: null });

const plan = (): FillPlan => ({
  jobId: "j1",
  url: "https://example.test/apply",
  fields: [field("#gender", "Gender", "gender", "female", "Female"), field("#auth", "Are you legally authorized to work in the US?", "authorized_to_work", "yes", "Yes"), { ...field("#why", "Why us?", "draft", null), kind: "select", action: "review" }],
  fills: [{ selector: "#gender", kind: "select", value: "female", picked: "Female" }, { selector: "#auth", kind: "select", value: "yes" }],
  uploads: [],
  drafts: [],
  reviews: [{ id: "#why", selector: "#why", kind: "select", label: "Why us?", options: ["A", "B"], why: "unsure" }],
  submitSelectors: [],
  jevCostUsd: 0,
});

describe("amendPlan", () => {
  it("writes the person's value into the field and the fills, so the submit guard checks the page against it", () => {
    const { plan: p, applied, refused } = amendPlan(plan(), undefined, [{ selector: "#gender", kind: "select", value: "male", optionLabel: "Male" }]);
    expect(refused).toEqual([]);
    expect(applied).toHaveLength(1);
    const g = p.fields.find((f) => f.selector === "#gender");
    expect(g).toMatchObject({ value: "male", optionLabel: "Male", key: "person", confidence: 1, action: "fill" });
    expect(p.fills.find((f) => f.selector === "#gender")).toEqual({ selector: "#gender", kind: "select", value: "male", picked: "Male" });
  });

  it("does not change the plan it was given", () => {
    const before = plan();
    amendPlan(before, undefined, [{ selector: "#gender", kind: "select", value: "male", optionLabel: "Male" }]);
    expect(before.fields[0]?.value).toBe("female");
  });

  it("refuses work authorization: that answer belongs to the profile", () => {
    const { refused, applied } = amendPlan(plan(), undefined, [{ selector: "#auth", kind: "select", value: "no", optionLabel: "No" }]);
    expect(applied).toEqual([]);
    expect(refused[0]?.why).toMatch(/profile/);
    expect(refusesAmendment({ key: "custom", label: "Will you now or in the future require sponsorship?" })).not.toBeNull();
  });

  it("refuses a field the plan does not know", () => {
    const { refused } = amendPlan(plan(), undefined, [{ selector: "#gone", kind: "text", value: "x", optionLabel: null }]);
    expect(refused[0]?.selector).toBe("#gone");
  });

  it("takes an answered review off the open list and adds a fill for it", () => {
    const { plan: p } = amendPlan(plan(), undefined, [{ selector: "#why", kind: "select", value: "b", optionLabel: "B" }]);
    expect(p.reviews).toEqual([]);
    expect(p.fills.some((f) => f.selector === "#why")).toBe(true);
  });

  it("replaces the writer's answer for a field the person changed", () => {
    const { resolution } = amendPlan(plan(), { verdict: "ready", reason: "", answers: [{ selector: "#why", value: "a", reusable: true }] }, [{ selector: "#why", kind: "select", value: "b", optionLabel: "B" }]);
    expect(resolution?.answers).toEqual([{ selector: "#why", value: "b", reusable: false }]);
  });
});
