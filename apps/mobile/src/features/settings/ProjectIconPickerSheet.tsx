import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts/project";
import { T, useGT, useMessages } from "gt-react-native";
import {
  memo,
  useDeferredValue,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Keyboard, Pressable, View, type TextInputInstance } from "react-native";

import { LucideProjectIcon } from "../../components/LucideProjectIcon";
import { ProjectIconGlyphView } from "../../components/ProjectFavicon";
import { AppText as Text } from "../../components/ui/AppText";
import { ListInputRow } from "../../components/ui/ListInputRow";
import { ListSection } from "../../components/ui/ListSection";
import { SearchField } from "../../components/ui/SearchField";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { Sheet } from "../../components/ui/Sheet";
import { type SheetFormHandle, SheetFormScrollView } from "../../components/ui/SheetFormScrollView";
import { cn } from "../../lib/cn";
import { resolveLucideProjectIconName, sameLucideProjectIcon } from "../../lib/lucideProjectIcons";
import {
  projectAutoMonogram,
  projectIconColorClassNames,
  resolveProjectIconGlyph,
  type ProjectIconGlyph,
} from "../../lib/projectIcon";
import {
  filterProjectIconNames,
  firstEmoji,
  formatProjectIconLabel,
  initialProjectIconDraft,
  PROJECT_EMOJI_CATEGORIES,
  PROJECT_EMOJIS,
  PROJECT_ICON_CATEGORIES,
  PROJECT_ICON_COLORS,
  projectIconFromDraft,
  type ProjectIconDraft,
} from "../../lib/projectIconOptions";

const GRID_PADDING = 8;
const MIN_CELL_SIZE = 44;
const MIN_SWATCH_WIDTH = 40;
/** Column counts that leave no ragged last row of the 18 colors. */
const SWATCH_COLUMNS = [18, 9, 6] as const;

type SetDraft = Dispatch<SetStateAction<ProjectIconDraft>>;

interface GridColumns {
  readonly columns: number;
  readonly cellWidth: number;
}

function gridColumns(width: number): GridColumns {
  const columns = Math.max(1, Math.floor(width / MIN_CELL_SIZE));
  return { columns, cellWidth: Math.floor(width / columns) };
}

function swatchColumns(width: number): GridColumns {
  const columns = SWATCH_COLUMNS.find((count) => width / count >= MIN_SWATCH_WIDTH) ?? 6;
  return { columns, cellWidth: Math.floor(width / columns) };
}

/** Picks an icon, emoji or monogram. Mount it per opening: the draft starts from `current`. */
export function ProjectIconPickerSheet(props: {
  readonly current: ProjectIconOverride | null;
  readonly projectName: string;
  readonly open: boolean;
  readonly onSelect: (icon: ProjectIconOverride) => void;
  /** Runs once the sheet has finished leaving. */
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { current, projectName } = props;
  const [draft, setDraft] = useState(() => initialProjectIconDraft(current, projectName));
  // Emptying the custom emoji field goes back to the emoji picked from the grid.
  const [pickedEmoji, setPickedEmoji] = useState(() =>
    PROJECT_EMOJIS.some((option) => option.emoji === draft.emoji) ? draft.emoji : "",
  );
  // Every card is as wide as the form, so one measurement sizes the cells of all grids.
  const [cardWidth, setCardWidth] = useState(0);
  const scroll = useRef<SheetFormHandle | null>(null);
  const gridWidth = cardWidth - GRID_PADDING * 2;
  const grid = gridWidth > 0 ? gridColumns(gridWidth) : null;
  const icon = projectIconFromDraft(draft);
  const save = () => {
    if (!icon) return;
    Keyboard.dismiss();
    props.onSelect(icon);
  };

  return (
    <Sheet
      title={gt`Choose project icon`}
      fullHeight
      open={props.open}
      onClose={props.onClose}
      confirm={{ label: gt`Save icon`, disabled: !icon, onPress: save }}
    >
      <SheetFormScrollView ref={scroll}>
        <View onLayout={(event) => setCardWidth(Math.floor(event.nativeEvent.layout.width))}>
          <IconPreview
            glyph={previewGlyph(icon, draft.color, projectName)}
            projectName={projectName}
          />
        </View>
        <SegmentedControl
          options={
            [
              { value: "lucide", label: gt`Icons` },
              { value: "emoji", label: gt`Emoji` },
              { value: "monogram", label: gt`Monogram` },
            ] as const
          }
          selected={draft.mode}
          onSelect={(mode) => {
            Keyboard.dismiss();
            setDraft((latest) => ({ ...latest, mode }));
          }}
        />
        {draft.mode !== "emoji" && gridWidth > 0 ? (
          <ColorSection
            grid={swatchColumns(gridWidth)}
            selected={draft.color}
            onDraftChange={setDraft}
          />
        ) : null}
        {draft.mode === "monogram" ? (
          <MonogramSection letters={draft.letters} valid={icon !== null} onDraftChange={setDraft} />
        ) : grid === null ? null : draft.mode === "lucide" ? (
          <LucideSections
            grid={grid}
            draft={draft}
            savedIcon={
              current?.kind === "lucide" ? resolveLucideProjectIconName(current.name) : null
            }
            onDraftChange={setDraft}
            onSearchStart={(top) => scroll.current?.scrollToSection(top)}
          />
        ) : (
          <EmojiSections
            grid={grid}
            emoji={draft.emoji}
            pickedEmoji={pickedEmoji}
            onPickedEmojiChange={setPickedEmoji}
            onDraftChange={setDraft}
          />
        )}
      </SheetFormScrollView>
    </Sheet>
  );
}

/** What saving would show, or the automatic monogram while the letters or emoji are not valid. */
function previewGlyph(
  icon: ProjectIconOverride | null,
  color: ProjectIconColor,
  projectName: string,
): ProjectIconGlyph | null {
  const glyph = resolveProjectIconGlyph(icon, projectName);
  if (glyph !== null) return glyph;
  const automatic = projectAutoMonogram(projectName);
  return automatic?.kind === "monogram" ? { ...automatic, color } : automatic;
}

function IconPreview(props: {
  readonly glyph: ProjectIconGlyph | null;
  readonly projectName: string;
}) {
  const gt = useGT();
  const { glyph } = props;
  return (
    <ListSection>
      <View accessible className="flex-row items-center gap-4 p-4">
        <View className="size-14 items-center justify-center rounded-2xl border-continuous bg-subtle">
          {glyph ? (
            <ProjectIconGlyphView glyph={glyph} size={glyph.kind === "monogram" ? 40 : 32} />
          ) : null}
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text textRole="headline" className="font-t3-semibold" numberOfLines={1}>
            {props.projectName}
          </Text>
          <Text textRole="footnote" className="text-foreground-muted" numberOfLines={1}>
            {glyph?.kind === "lucide"
              ? formatProjectIconLabel(glyph.name)
              : glyph?.kind === "emoji"
                ? gt`Emoji`
                : gt`Monogram`}
          </Text>
        </View>
      </View>
    </ListSection>
  );
}

function GridSection(props: {
  readonly title?: string;
  readonly grid: GridColumns;
  readonly children: ReactNode;
}) {
  return (
    <ListSection {...(props.title === undefined ? {} : { title: props.title })}>
      <View style={{ padding: GRID_PADDING }}>
        <View
          className="flex-row flex-wrap self-center"
          style={{ width: props.grid.columns * props.grid.cellWidth }}
        >
          {props.children}
        </View>
      </View>
    </ListSection>
  );
}

function ColorSection(props: {
  readonly grid: GridColumns;
  readonly selected: ProjectIconColor;
  readonly onDraftChange: SetDraft;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <GridSection title={gt`Color`} grid={props.grid}>
      {PROJECT_ICON_COLORS.map((option) => {
        const selected = option.value === props.selected;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={m(option.label)}
            accessibilityState={{ selected }}
            onPress={() => props.onDraftChange((draft) => ({ ...draft, color: option.value }))}
            className="items-center justify-center active:opacity-60"
            style={{ width: props.grid.cellWidth, height: MIN_CELL_SIZE }}
          >
            <View
              className={cn(
                "size-9 items-center justify-center rounded-full border-2",
                selected ? "border-foreground" : "border-transparent",
              )}
            >
              <View className={cn("size-6 rounded-full", option.swatchClassName)} />
            </View>
          </Pressable>
        );
      })}
    </GridSection>
  );
}

const CELL_CLASS_NAME = "items-center justify-center rounded-xl border active:opacity-60";
const SELECTED_CELL_CLASS_NAME = "border-border bg-subtle-strong";

// Memoized, because the compiler does not cache the items of a list: a pick redraws two cells
// instead of every icon in the sheet.
const IconCell = memo(function IconCell(props: {
  readonly name: string;
  readonly width: number;
  /** The draft's color on the selected icon; null on the others. */
  readonly selectedColor: ProjectIconColor | null;
  readonly onSelect: (name: string) => void;
}) {
  const { name, selectedColor } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={formatProjectIconLabel(name)}
      accessibilityState={{ selected: selectedColor !== null }}
      onPress={() => props.onSelect(name)}
      className={cn(
        CELL_CLASS_NAME,
        selectedColor === null ? "border-transparent" : SELECTED_CELL_CLASS_NAME,
      )}
      style={{ width: props.width, height: MIN_CELL_SIZE }}
    >
      <LucideProjectIcon
        name={name}
        size={22}
        tintColorClassName={
          selectedColor === null
            ? "accent-foreground-muted"
            : projectIconColorClassNames(selectedColor).tint
        }
      />
    </Pressable>
  );
});

function LucideSections(props: {
  readonly grid: GridColumns;
  readonly draft: ProjectIconDraft;
  readonly savedIcon: string | null;
  readonly onDraftChange: SetDraft;
  readonly onSearchStart: (top: number) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { grid, draft, savedIcon, onDraftChange } = props;
  const inputRef = useRef<TextInputInstance>(null);
  const top = useRef(0);
  const [query, setQuery] = useState("");
  // Typing stays ahead of drawing up to 60 results.
  const shownQuery = useDeferredValue(query);
  const matches = filterProjectIconNames(shownQuery);
  const select = (iconName: string) => onDraftChange((latest) => ({ ...latest, iconName }));
  const cells = (names: ReadonlyArray<string>) =>
    names.map((name) => (
      <IconCell
        key={name}
        name={name}
        width={grid.cellWidth}
        selectedColor={sameLucideProjectIcon(name, draft.iconName) ? draft.color : null}
        onSelect={select}
      />
    ));
  // A saved or picked icon outside the sections stays visible at the top.
  const current = (
    sameLucideProjectIcon(draft.iconName, savedIcon)
      ? [draft.iconName]
      : [draft.iconName, savedIcon]
  ).filter(
    (name): name is string =>
      name !== null &&
      resolveLucideProjectIconName(name) !== null &&
      !matches.some((match) => sameLucideProjectIcon(match, name)),
  );

  return (
    <>
      <View
        className="flex-row"
        onLayout={(event) => {
          top.current = event.nativeEvent.layout.y;
        }}
      >
        <SearchField
          inputRef={inputRef}
          autoFocus={false}
          accessibilityLabel={gt`Search Lucide icons`}
          clearAccessibilityLabel={gt`Clear search`}
          placeholder={gt`Search all Lucide icons`}
          value={query}
          onChangeText={(next) => {
            // Makes room for the results, which otherwise start behind the keyboard.
            if (!query && next) props.onSearchStart(top.current);
            setQuery(next);
          }}
        />
      </View>
      {shownQuery.trim() ? (
        // Keeps the search field in place on Android while the results shrink.
        <View className="min-h-96">
          {matches.length > 0 ? (
            <GridSection grid={grid}>{cells(matches)}</GridSection>
          ) : (
            <Text
              textRole="footnote"
              accessibilityLiveRegion="polite"
              className="py-10 text-center text-foreground-muted"
            >
              <T>No icons found.</T>
            </Text>
          )}
        </View>
      ) : (
        <>
          {current.length > 0 ? (
            <GridSection title={gt`Current`} grid={grid}>
              {cells(current)}
            </GridSection>
          ) : null}
          {PROJECT_ICON_CATEGORIES.map((category) => (
            <GridSection key={category.icons[0]} title={m(category.label)} grid={grid}>
              {cells(category.icons)}
            </GridSection>
          ))}
        </>
      )}
    </>
  );
}

const EmojiCell = memo(function EmojiCell(props: {
  readonly emoji: string;
  readonly label: string;
  readonly width: number;
  readonly selected: boolean;
  readonly onSelect: (emoji: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={() => props.onSelect(props.emoji)}
      className={cn(
        CELL_CLASS_NAME,
        props.selected ? SELECTED_CELL_CLASS_NAME : "border-transparent",
      )}
      style={{ width: props.width, height: MIN_CELL_SIZE }}
    >
      <ProjectIconGlyphView glyph={{ kind: "emoji", emoji: props.emoji }} size={30} />
    </Pressable>
  );
});

function EmojiSections(props: {
  readonly grid: GridColumns;
  readonly emoji: string;
  readonly pickedEmoji: string;
  readonly onPickedEmojiChange: (emoji: string) => void;
  readonly onDraftChange: SetDraft;
}) {
  const gt = useGT();
  const m = useMessages();
  const { emoji, pickedEmoji, onPickedEmojiChange, onDraftChange } = props;
  const [customEmoji, setCustomEmoji] = useState(
    PROJECT_EMOJIS.some((option) => option.emoji === emoji) ? "" : emoji,
  );
  const select = (next: string) => {
    setCustomEmoji("");
    onPickedEmojiChange(next);
    onDraftChange((latest) => ({ ...latest, emoji: next }));
  };
  const invalid = customEmoji.trim() !== "" && firstEmoji(customEmoji) === null;
  return (
    <>
      {PROJECT_EMOJI_CATEGORIES.map((category) => (
        <GridSection key={category.emojis[0]?.emoji} title={m(category.label)} grid={props.grid}>
          {category.emojis.map((option) => (
            <EmojiCell
              key={option.emoji}
              emoji={option.emoji}
              label={m(option.label)}
              width={props.grid.cellWidth}
              selected={option.emoji === emoji}
              onSelect={select}
            />
          ))}
        </GridSection>
      ))}
      <ListSection
        title={gt`Or paste any emoji`}
        problem={invalid ? gt`This is not an emoji.` : undefined}
      >
        <ListInputRow
          accessibilityLabel={gt`Custom emoji`}
          placeholder={gt`Paste an emoji`}
          keyboard="verbatim"
          returnKeyType="done"
          value={customEmoji}
          onChangeText={(value) => {
            setCustomEmoji(value);
            onDraftChange((latest) => ({
              ...latest,
              emoji: value.trim() ? (firstEmoji(value) ?? value) : pickedEmoji,
            }));
          }}
        />
      </ListSection>
    </>
  );
}

function MonogramSection(props: {
  readonly letters: string;
  readonly valid: boolean;
  readonly onDraftChange: SetDraft;
}) {
  const gt = useGT();
  const hint = gt`One or two letters or numbers.`;
  return (
    <ListSection {...(props.valid ? { footer: hint } : { problem: hint })}>
      <ListInputRow
        label={gt`Letters`}
        keyboard="verbatim"
        returnKeyType="done"
        value={props.letters}
        onChangeText={(letters) => props.onDraftChange((draft) => ({ ...draft, letters }))}
      />
    </ListSection>
  );
}
