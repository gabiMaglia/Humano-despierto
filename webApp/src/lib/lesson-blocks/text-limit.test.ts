import { describe, expect, it } from "vitest";
import { textLimitState } from "./text-limit";

describe("textLimitState (T-124)", () => {
  it("avisa desde el 90 % y bloquea sobre el tope", () => {
    expect(textLimitState(0, 20000)).toBe("ok");
    expect(textLimitState(17999, 20000)).toBe("ok");
    expect(textLimitState(18000, 20000)).toBe("near");
    expect(textLimitState(20000, 20000)).toBe("near");
    expect(textLimitState(20001, 20000)).toBe("over");
  });
});
