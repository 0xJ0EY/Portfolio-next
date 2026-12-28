import { describe, expect, it } from "vitest";
import { Err, Ok, unwrap } from "./index";

describe("Ok", () => {
  it("wraps the value in a successful result", () => {
    expect(Ok(42)).toEqual({ ok: true, value: 42 });
  });
});

describe("Err", () => {
  it("wraps the error in a failed result", () => {
    const error = new Error("Something went wrong");
    const result = Err(error);

    expect(result.ok).toBe(false);
    expect(result.value).toBe(error);
  });

  it("supports errors that aren't an instance of Error", () => {
    expect(Err<number, string>("not found")).toEqual({ ok: false, value: "not found" });
  });
});

describe("unwrap", () => {
  it("returns the value of a successful result", () => {
    const value = { name: "file.txt" };

    expect(unwrap(Ok(value))).toBe(value);
  });

  it("returns null for a failed result", () => {
    expect(unwrap(Err(new Error("Something went wrong")))).toBeNull();
  });

  it.each([0, "", false, undefined])("keeps the falsy value %j of a successful result", (value) => {
    expect(unwrap(Ok(value))).toBe(value);
  });
});
