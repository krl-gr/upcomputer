/** A message as one plain line for a bot's row: markdown marks and line breaks go, the words stay. */
export function botPreviewText(markdown: string): string {
  return (
    markdown
      .replace(/^\s*(?:```|~~~).*$/gm, " ")
      .replace(/^\s*\|?[\s:|]*-{3,}[\s:|-]*$/gm, " ")
      .replace(/^\s*(?:>\s?)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?)?/gm, "")
      // The server cuts long messages, which can leave the last link without its end.
      .replace(/!?\[([^\]]*)\]\([^)]*(?:\)|$)/g, "$1")
      .replace(/(`+|\*{1,3}|~~)(?=\S)(.+?)\1/g, "$2")
      .replace(/(?<!\w)(_{1,3})(?=\S)(.+?)\1(?!\w)/g, "$2")
      .replace(/\s*\|\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}
