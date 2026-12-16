import { expect, it } from "@effect/vitest";

import { accountEmailSender, deletionNotice } from "./AccountEmails.ts";

it("sends the deletion notice as Up.computer, with replies to our support inbox", () => {
  const notice = deletionNotice({
    from: accountEmailSender("up.computer").address,
    to: "user@example.com",
  });

  expect(notice.from).toEqual({ email: "noreply@mail.up.computer", name: "Up.computer" });
  expect(notice.replyTo).toBe("support@up.computer");
  expect(notice.subject).toBe("Your Up.computer account has been deleted");
  for (const body of [notice.text, notice.html]) {
    expect(body).toMatch(/\.upcomputer(<\/span>)? folder in your home folder/);
    expect(body).toContain("support@up.computer");
    expect(body).not.toMatch(/\bT3\b|t3\.codes|t3\.tools|\.t3\b/i);
  }
  expect(notice.html).toContain('src="https://up.computer/apple-touch-icon.png"');
});
