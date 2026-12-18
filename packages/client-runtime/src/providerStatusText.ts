/**
 * Up.computer: provider status messages mark commands with Markdown backticks ("run `muse login`"),
 * but clients show them as plain text, where the backticks read as stray characters.
 */
export function providerStatusText(message: string): string {
  return message.replace(/`([^`\n]+)`/g, "$1");
}
