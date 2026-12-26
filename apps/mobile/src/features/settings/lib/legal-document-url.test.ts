import { describe, expect, it } from "vite-plus/test";

import { isLegalDocumentUrl, LEGAL_URL } from "./legal-document-url";

describe("isLegalDocumentUrl", () => {
  it.each(["https://example.com/legal", "https://up.computer/legal"])(
    "rejects a URL outside the legal-document allowlist: %s",
    (url) => {
      expect(isLegalDocumentUrl(url)).toBe(false);
    },
  );

  it("opens the privacy page, also after the site adds a slash", () => {
    expect(LEGAL_URL).toBe("https://up.computer/privacy");
    expect(isLegalDocumentUrl("https://up.computer/privacy/")).toBe(true);
  });
});
