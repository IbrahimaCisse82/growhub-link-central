import { describe, expect, it } from "vitest";
import { escapeHtml } from "@/lib/escapeHtml";

describe("escapeHtml", () => {
  it("neutralise une balise injectée dans un nom", () => {
    expect(escapeHtml(`</title><script>alert("x")</script>`)).toBe("&lt;/title&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
  it("accepte les valeurs vides", () => {
    expect(escapeHtml(null)).toBe("");
  });
});
