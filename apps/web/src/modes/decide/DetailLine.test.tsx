import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DetailLine } from "./DetailLine.js";

const url = "https://example.invalid/harbor/pull/65";

describe("DetailLine", () => {
  it("renders the link line as a safe new-tab anchor", () => {
    const html = renderToStaticMarkup(<DetailLine line={`Link: ${url}`} href={url} />);
    expect(html).toContain(`<a href="${url}" target="_blank" rel="noopener noreferrer">`);
  });
  it("keeps a link line as plain text when the scheme is not allowed", () => {
    const html = renderToStaticMarkup(<DetailLine line="Link: javascript:alert(1)" href={undefined} />);
    expect(html).toBe("Link: javascript:alert(1)");
  });
  it("leaves other lines alone", () => {
    expect(renderToStaticMarkup(<DetailLine line="Default: x" href={url} />)).toBe("Default: x");
  });
});
