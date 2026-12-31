import { describe, expect, it } from "vite-plus/test";

import {
  clearComposerRecipientMentions,
  clearComposerRecipientOfToken,
  composerRecipientMention,
  findComposerRecipient,
  collectComposerRecipientMentions,
  matchComposerRecipients,
  parseComposerRecipientMessage,
  withoutComposerRecipientChats,
  writeComposerRecipients,
} from "./composerRecipients.ts";

const release = { name: "Release helper" };
const releaseNotes = { name: "Release" };
const inbox = { name: "Inbox manager" };
const research = { name: "Research assistant" };

describe("matchComposerRecipients", () => {
  it("ranks a name start over a word start over text inside the name", () => {
    const helper = { name: "Helper" };
    const shell = { name: "Shell" };
    expect(matchComposerRecipients([shell, release, helper], "hel")).toEqual([
      helper,
      release,
      shell,
    ]);
  });

  it("matches without case and keeps the given order on ties", () => {
    expect(matchComposerRecipients([research, release, inbox], "RE")).toEqual([research, release]);
  });

  it("offers every recipient for a bare @, up to the menu's cap", () => {
    const many = Array.from({ length: 10 }, (_, index) => ({ name: `Bot ${index}` }));
    expect(matchComposerRecipients(many, "")).toEqual(many.slice(0, 8));
  });

  it("offers nobody the query does not name", () => {
    expect(matchComposerRecipients([release, inbox], "zzz")).toEqual([]);
  });
});

describe("parseComposerRecipientMessage", () => {
  it("sends the text after a leading @name to that recipient", () => {
    expect(
      parseComposerRecipientMessage("@Release helper prepare version 2.1", [inbox, release]),
    ).toEqual({ recipient: release, text: "prepare version 2.1" });
  });

  it("reads the longest name, so a shorter name that starts it does not win", () => {
    expect(
      parseComposerRecipientMessage("@release helper ship it", [releaseNotes, release]),
    ).toEqual({ recipient: release, text: "ship it" });
    expect(parseComposerRecipientMessage("@Release ship it", [releaseNotes, release])).toEqual({
      recipient: releaseNotes,
      text: "ship it",
    });
  });

  it("reads the quoted mention the menu writes, for every name it writes", () => {
    const quoted = { name: 'Say "hi"' };
    for (const recipient of [release, inbox, releaseNotes, quoted]) {
      expect(
        parseComposerRecipientMessage(`${composerRecipientMention(recipient.name)}go`, [
          release,
          inbox,
          releaseNotes,
          quoted,
        ]),
      ).toEqual({ recipient, text: "go" });
    }
    expect(composerRecipientMention("Release helper")).toBe('@"Release helper" ');
    expect(composerRecipientMention("Nova")).toBe("@Nova ");
  });

  it("keeps the message's own lines and ignores space before the mention", () => {
    expect(parseComposerRecipientMessage("  @Inbox manager\nfirst\nsecond ", [inbox])).toEqual({
      recipient: inbox,
      text: "first\nsecond",
    });
  });

  it("returns an empty message for a mention alone, so the send can ask for one", () => {
    expect(parseComposerRecipientMessage("@Inbox manager", [inbox])).toEqual({
      recipient: inbox,
      text: "",
    });
  });

  it("leaves a typed @name inside the text as ordinary text for the open chat", () => {
    const cerbero = { name: "Cérbero" };
    expect(
      parseComposerRecipientMessage("oi @Cérbero, o que está fazendo?", [inbox, cerbero]),
    ).toBeNull();
    expect(parseComposerRecipientMessage("See the comment from @Inbox manager", [inbox])).toBe(
      null,
    );
    expect(parseComposerRecipientMessage('thanks (@"Release helper")', [release])).toBeNull();
  });

  it("keeps a message in the open chat however many recipients are picked inside it", () => {
    const bots = ["Nova", "Content Maker (g)", "Developer"].map((name, index) => ({
      id: `feature:tasks:bot:${index}`,
      name,
    }));
    const picks = bots.map((bot) => composerRecipientMention(bot.id));
    expect(parseComposerRecipientMessage(`ask ${picks[0]}about this`, bots)).toBeNull();
    expect(parseComposerRecipientMessage(`ask ${picks.join("")}about this`, bots)).toBeNull();
  });

  it("reads a mention followed by punctuation, dropping it when the mention opens the message", () => {
    const cerbero = { name: "Cérbero" };
    for (const prompt of [
      "@Cérbero , o que esta fazendo agora?",
      "@Cérbero, o que esta fazendo agora?",
      "@cérbero: o que esta fazendo agora?",
      // Decomposed accents, as some keyboards type them.
      "@Ce\u0301rbero, o que esta fazendo agora?",
    ]) {
      expect(parseComposerRecipientMessage(prompt, [cerbero])).toEqual({
        recipient: cerbero,
        text: "o que esta fazendo agora?",
      });
    }
    expect(parseComposerRecipientMessage("is it done @Cérbero?", [cerbero])).toBeNull();
  });

  it("sends to the opening mention only, leaving later typed names as written", () => {
    expect(parseComposerRecipientMessage("@Inbox manager tell @Inbox manager hi", [inbox])).toEqual(
      { recipient: inbox, text: "tell @Inbox manager hi" },
    );
    expect(
      parseComposerRecipientMessage("@Inbox manager ask @Research assistant", [
        inbox,
        research,
        release,
      ]),
    ).toEqual({ recipient: inbox, text: "ask @Research assistant" });
  });

  it("goes to the opening recipient when others are picked later, and still names them", () => {
    const nova = { id: "feature:tasks:bot:nova", name: "Nova" };
    const pick = composerRecipientMention(nova.id);
    expect(parseComposerRecipientMessage(`@Inbox manager ask ${pick}hi`, [inbox, nova])).toEqual({
      recipient: inbox,
      text: `ask ${pick}hi`,
    });
  });

  it("matches NFD-stored bot names unquoted with punctuation", () => {
    const nfdCerbero = { id: "bot:cerbero", name: "Ce\u0301rbero" };
    expect(parseComposerRecipientMessage("@Cérbero, o que está fazendo?", [nfdCerbero])).toEqual({
      recipient: nfdCerbero,
      text: "o que está fazendo?",
    });
    expect(parseComposerRecipientMessage("oi @Cérbero!", [nfdCerbero])).toBeNull();
  });

  it("resolves duplicate bot names by bot id so both stay reachable", () => {
    const first = { id: "feature:upcomputer.tasks.web:bot:nova-1", name: "Nova" };
    const second = { id: "feature:upcomputer.tasks.web:bot:nova-2", name: "Nova" };
    expect(findComposerRecipient([first, second], second.id)).toBe(second);
    expect(
      collectComposerRecipientMentions(`ask ${composerRecipientMention(second.id)}and @Nova`, [
        first,
        second,
      ]).map((mention) => mention.recipient),
    ).toEqual([second, first]);
    expect(
      parseComposerRecipientMessage(`${composerRecipientMention(second.id)}check staging`, [
        first,
        second,
      ]),
    ).toEqual({ recipient: second, text: "check staging" });
    expect(
      parseComposerRecipientMessage(`ask ${composerRecipientMention(second.id)}please`, [
        first,
        second,
      ]),
    ).toBeNull();
    expect(composerRecipientMention("team/bot")).toBe('@"team/bot" ');
  });

  it("leaves other prompts for the open chat", () => {
    expect(parseComposerRecipientMessage("@Inbox managers are busy", [inbox])).toBeNull();
    expect(parseComposerRecipientMessage("@Inbox manager-bot hi", [inbox])).toBeNull();
    expect(parseComposerRecipientMessage("@src/index.ts explain", [inbox])).toBeNull();
    expect(parseComposerRecipientMessage("mail me@Nova.dev", [{ name: "Nova" }])).toBeNull();
    expect(parseComposerRecipientMessage("open @Nova.ts", [{ name: "Nova" }])).toBeNull();
    expect(parseComposerRecipientMessage("@Inbox manager hi", [])).toBeNull();
    expect(parseComposerRecipientMessage('@"Inbox" hi', [inbox])).toBeNull();
  });
});

describe("clearComposerRecipientOfToken", () => {
  it("names a recipient only when the token has no other text a chip would hide", () => {
    const nova = { id: "feature:upcomputer.tasks.web:bot:nova", name: "Nova" };
    const named = (value: string) => clearComposerRecipientOfToken(value, [nova, inbox]);
    expect(["nova", nova.id, inbox.name].map(named)).toEqual([nova, nova, inbox]);
    expect(
      ["Nova's", "Nova…next", "nova+page.svelte", `${nova.id}'s`, "Inbox manager's"].map(named),
    ).toEqual([null, null, null, null, null]);
  });
});

describe("writeComposerRecipients", () => {
  const write = (text: string, bots: ReadonlyArray<{ id: string; name: string }>) =>
    writeComposerRecipients(text, bots, (bot) => bot.id.replace("menu:", ""));
  const bot = (id: string, name: string) => ({ id: `menu:${id}`, name });
  const pick = (picked: { readonly id: string }) => composerRecipientMention(picked.id);

  it("writes a picked recipient by name, or by its own id when the name is shared", () => {
    const maker = bot("maker", "Content Maker (g)");
    const first = bot("nova-1", "Nova");
    const second = bot("nova-2", "Nova");
    const bots = [maker, first, second];
    expect(write(`ask ${pick(maker)}and ${pick(second)}about @src/a.ts`, bots)).toBe(
      "ask @Content Maker (g) and @nova-2 about @src/a.ts",
    );
    expect(write("ask @Nova about this", bots)).toBe("ask @Nova about this");
  });

  it("reads what it wrote as the same recipients, so a sent message can show them", () => {
    const maker = { ...bot("maker", "Content Maker (g)"), sentId: "maker" };
    const first = { ...bot("nova-1", "Nova"), sentId: "nova-1" };
    const second = { ...bot("nova-2", "Nova"), sentId: "nova-2" };
    const bots = [maker, first, second];
    const sent = write(`ask ${pick(maker)}and ${pick(second)}, not @Nova`, bots);
    expect(
      clearComposerRecipientMentions(sent, bots).map(({ recipient, start, end }) => [
        recipient,
        sent.slice(start, end),
      ]),
    ).toEqual([
      [maker, "@Content Maker (g)"],
      [second, "@nova-2"],
    ]);
  });

  it("quotes a name that the next word would turn into another recipient", () => {
    const short = bot("release", "Release");
    const text = write(`ask ${pick(short)}helper questions`, [short, bot("rh", "Release helper")]);
    expect(text).toBe('ask @"Release" helper questions');
  });
});

describe("withoutComposerRecipientChats", () => {
  it("leaves out a recipient's own chat on the composer's computer only", () => {
    const botChat = { environmentId: "here", id: "bot-chat:nova" };
    const chat = { environmentId: "here", id: "thread-1" };
    const elsewhere = { environmentId: "linked", id: "bot-chat:nova" };
    expect(
      withoutComposerRecipientChats([botChat, chat, elsewhere], "here", [
        { chatThreadId: "bot-chat:nova" },
        {},
      ]),
    ).toEqual([chat, elsewhere]);
  });
});
