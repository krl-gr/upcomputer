/**
 * A header accessory can hide the chat header's content (a bot chat has none). The header then
 * stays a transparent bar over the conversation, which this class pulls up under it. On desktop
 * the bar is still the window's drag region, and the window takes every click inside it whatever
 * is drawn there, so the timeline keeps its first row below the bar (see `MessagesTimeline`).
 */
export const CONVERSATION_UNDER_HIDDEN_HEADER_CLASS =
  "group-has-[[data-chat-header-hidden]]/chat-column:-mt-[var(--workspace-topbar-height)]";
