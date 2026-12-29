import { describe, expect, it } from "vitest";
import { capitalize, isCapitalized, isLowerCase, isUpperCase } from "./util";

describe("capitalize", () => {
  it.each([
    ["", ""],
    ["a", "A"],
    ["hello", "Hello"],
    ["Hello", "Hello"],
    ["hELLO", "HELLO"]
  ])("capitalizes '%s'", (text, expected) => {
    expect(capitalize(text)).toBe(expected);
  });
});

it.each([
  { text: "hello", upper: false, lower: true, capitalized: false },
  { text: "Hello", upper: false, lower: false, capitalized: true },
  { text: "HELLO", upper: true, lower: false, capitalized: true },
  { text: "hELLO", upper: false, lower: false, capitalized: false }
])("detects the casing of $text", ({ text, upper, lower, capitalized }) => {
  expect(isUpperCase(text)).toBe(upper);
  expect(isLowerCase(text)).toBe(lower);
  expect(isCapitalized(text)).toBe(capitalized);
});
