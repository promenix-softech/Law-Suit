import { describe, expect, it } from "vitest";
import { guarantorChanges, guarantorsOf } from "./guarantors";

describe("guarantorsOf", () => {
  it("keeps one guarantor with the whole address", () => {
    expect(guarantorsOf("Kiran Test Pawar", "Flat 1; Demo Road, Pune")).toEqual([{ name: "Kiran Test Pawar", address: "Flat 1; Demo Road, Pune" }]);
  });
  it("splits several, each with its own address", () => {
    expect(guarantorsOf("Kiran Test Pawar; Meena Test Joshi", "Demo Road, Pune; Sample Lane, Nashik")).toEqual([
      { name: "Kiran Test Pawar", address: "Demo Road, Pune" },
      { name: "Meena Test Joshi", address: "Sample Lane, Nashik" },
    ]);
  });
  it("gives nobody an address when the numbers do not agree, and drops a repeated name", () => {
    expect(guarantorsOf("Kiran Test Pawar; Meena Test Joshi; kiran test pawar", "Demo Road, Pune")).toEqual([
      { name: "Kiran Test Pawar", address: null },
      { name: "Meena Test Joshi", address: null },
    ]);
  });
  it("is empty when no guarantor was read", () => {
    expect(guarantorsOf(undefined, "Demo Road")).toEqual([]);
  });
});

describe("guarantorChanges", () => {
  const a = { id: "a", name: "Kiran Test Pawar", position: 2 };
  const b = { id: "b", name: "Meena Test Joshi", position: 3 };
  const g = (name: string) => ({ name, address: null });

  it("adds guarantors to a new case", () => {
    expect(guarantorChanges([], [g("A"), g("B")])).toEqual({ update: [], insert: [g("A"), g("B")] });
  });
  it("corrects a misread name instead of adding a second guarantor", () => {
    expect(guarantorChanges([a], [g("Kiran Test Pawer")])).toEqual({ update: [{ id: "a", ...g("Kiran Test Pawer") }], insert: [] });
  });
  it("adds only the new one when the list grows", () => {
    expect(guarantorChanges([a], [g("Kiran Test Pawar"), g("Meena Test Joshi")])).toEqual({
      update: [{ id: "a", ...g("Kiran Test Pawar") }],
      insert: [g("Meena Test Joshi")],
    });
  });
  it("never overwrites someone when the case has more guarantors than the list", () => {
    expect(guarantorChanges([a, b], [g("Someone Else Demo")])).toEqual({ update: [], insert: [g("Someone Else Demo")] });
    expect(guarantorChanges([a, b], [g("Meena Test Joshi")])).toEqual({ update: [{ id: "b", ...g("Meena Test Joshi") }], insert: [] });
  });
});
