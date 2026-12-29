/** Plain text whose `backtick` parts read as code, for hints that come as one string. */
export function InlineCodeText({ text }: { readonly text: string }) {
  return text.split(/`([^`]+)`/).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      // oxlint-disable-next-line react/no-array-index-key -- the parts of one string never reorder
      <code key={index} className="rounded bg-muted px-1 py-px text-2xs">
        {part}
      </code>
    ),
  );
}
