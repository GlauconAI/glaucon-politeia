import { it, expect } from "vitest";
import seed from "../go-assets/catalog.json";
import { validate } from "../lib/go/catalog";
const extra = {
  ...seed[14],
  id: "example",
  whole: true,
  category: "基础",
  related: ["go-0"],
};
it("allows a new study and category", () =>
  expect(validate([...seed, extra], seed).at(-1)).toEqual(extra));
it("rejects unsafe lessons and illegal diagrams", () => {
  for (const bad of [
    { title: "<script>" },
    { why: "file:///private" },
    { id: "go-0" },
    { private: true },
    { moves: ["I1"] },
    { related: ["missing"] },
    { black: ["D4"], white: ["D4"] },
    { moves: ["Q4", "Q4"], focus: 0 },
    { white: ["A2", "B1"], moves: ["A1"], focus: 0 },
  ])
    expect(() => validate([...seed, { ...extra, ...bad }], seed)).toThrow();
});
