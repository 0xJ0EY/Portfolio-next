import { afterEach, describe, expect, it, vi } from "vitest";
import { SystemService } from "./System";

describe("SystemService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([["?debug", true], ["?other=1", false], ["", false]])("with the query '%s' has debug set to %s", (search, expected) => {
    vi.stubGlobal("window", { location: { search } });

    const service = new SystemService();
    expect(service.isDebug()).toBe(false);

    service.init();
    expect(service.isDebug()).toBe(expected);
  });
});
