import { describe, expect, it } from "vitest";
import { toSpeech } from "./speech.js";

describe("toSpeech", () => {
  it("drops parenthesised tracker ids", () => {
    expect(toSpeech("Answer the pricing question (oplify-api T-39) and review the PR (bh-morning T-489).")).toBe("Answer the pricing question and review the PR.");
  });
  it("drops bare ids, PR numbers and urls", () => {
    expect(toSpeech("Merge #60 and T-123 now, see https://github.com/x/y/pull/60 for more.")).toBe("Merge and now, see for more.");
  });
  it("keeps two sentences at most", () => {
    expect(toSpeech("One. Two. Three. Four.")).toBe("One. Two.");
  });
  it("caps at 40 words", () => {
    const long = Array.from({ length: 60 }, (_, i) => `w${i}`).join(" ");
    const out = toSpeech(long);
    expect(out.split(/\s+/).length).toBe(40);
    expect(out.endsWith(".")).toBe(true);
  });
  it("leaves short plain text alone", () => {
    expect(toSpeech("Nothing needs you today.")).toBe("Nothing needs you today.");
  });
});
