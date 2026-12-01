import { describe, expect, it } from "vitest";
import { parseLook, resolveLook } from "./resolve.js";

describe("resolveLook", () => {
  it("defaults to A", () => {
    expect(resolveLook("", null)).toBe("a");
  });
  it("uses the remembered look", () => {
    expect(resolveLook("", "c")).toBe("c");
  });
  it("lets ?look= win over the remembered look", () => {
    expect(resolveLook("?look=b", "c")).toBe("b");
  });
  it("ignores junk in the URL and storage", () => {
    expect(resolveLook("?look=zzz", "nope")).toBe("a");
    expect(resolveLook("?look=zzz", "b")).toBe("b");
  });
  it("parses only a, b, c", () => {
    expect(parseLook("a")).toBe("a");
    expect(parseLook("d")).toBeNull();
    expect(parseLook(null)).toBeNull();
  });
});
