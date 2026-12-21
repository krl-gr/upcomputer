import {
  resolveSidebarRowLines,
  type SidebarRowLayout,
  type SidebarRowToken,
} from "@t3tools/client-runtime/thread-row-layout";
import { useMessages } from "gt-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { cn } from "../../../lib/cn";
import { threadRowItemNode, type ThreadRowItemContent } from "../../threads/thread-list-items";

export const SIDEBAR_PROJECT_ICON_SIZE = 22;
const METADATA_PROJECT_ICON_SIZE = 16;
const TITLE_LINE_GAP = 12;
const VISIBLE_ROW_LINES = ["top", "middle", "bottom"] as const;

const isTextItem = (token: SidebarRowToken) =>
  token.id === "title" ||
  token.id === "projectName" ||
  ((token.id === "branch" || token.id === "environment") && token.form !== "compact");

export interface SidebarRowLinesProps {
  readonly layout: SidebarRowLayout;
  readonly sidebar: boolean;
  readonly selected: boolean;
  readonly foregroundClassName: string;
  readonly mutedClassName: string;
  readonly title: string;
  readonly titleDimmed?: boolean;
  readonly statusWord: { readonly label: string; readonly className: string } | null;
  readonly renderProjectIcon: (size: number) => ReactNode;
  readonly hasProjectIcon: boolean;
  /** Number of icons rendered in the project icon slot (1 for single/scratch, 2+ for linked stack). */
  readonly projectIconCount?: number;
  readonly projectName: string | null;
  readonly renderTime: (onTitleLine: boolean) => ReactNode;
  readonly hasTime: boolean;
  readonly itemContent: ThreadRowItemContent;
  readonly belowTitle?: ReactNode;
}

/**
 * Renders our phone card lines from `SidebarRowLayout`. With `PHONE_DEFAULT_STORED_LAYOUT` this
 * produces our single-line card (project icon, inline status + truncated title, time/run counts);
 * moving chips to other lines, toggling forms, spacers, or Same height updates every card.
 */
export function SidebarRowLines(props: SidebarRowLinesProps) {
  const m = useMessages();
  const { layout, itemContent } = props;
  const { metrics } = itemContent;
  const titleLine =
    VISIBLE_ROW_LINES.find((line) => layout[line].some((token) => token.id === "title")) ?? "top";
  const titleLineIndex = VISIBLE_ROW_LINES.indexOf(titleLine);
  const titleWraps = layout[titleLine].some(
    (token) => token.id === "title" && token.form === "wrap",
  );

  const nodes = new Map<SidebarRowToken, ReactNode>();
  const itemNode = (token: SidebarRowToken, onTitleLine: boolean): ReactNode => {
    if (nodes.has(token)) return nodes.get(token);
    let node: ReactNode;
    switch (token.id) {
      case "title":
        node = (
          <Text
            className="text-base"
            numberOfLines={token.form === "wrap" ? 2 : 1}
            onTextLayout={titleWraps ? metrics.onTitleTextLayout : undefined}
          >
            {props.statusWord ? (
              <Text
                className={cn(
                  "text-base",
                  props.selected ? props.foregroundClassName : props.statusWord.className,
                )}
              >
                {`${props.statusWord.label}  `}
              </Text>
            ) : null}
            <Text
              className={cn(
                "text-base",
                props.foregroundClassName,
                props.titleDimmed && "opacity-55",
              )}
            >
              {props.title}
            </Text>
          </Text>
        );
        break;
      case "projectIcon":
        node = props.hasProjectIcon
          ? props.renderProjectIcon(
              onTitleLine ? SIDEBAR_PROJECT_ICON_SIZE : METADATA_PROJECT_ICON_SIZE,
            )
          : null;
        break;
      case "projectName":
        node = props.projectName ? (
          <Text className={cn("text-xs", props.mutedClassName)} numberOfLines={1}>
            {props.projectName}
          </Text>
        ) : null;
        break;
      case "time":
        node = props.hasTime ? props.renderTime(onTitleLine) : null;
        break;
      default:
        node = threadRowItemNode(token, itemContent, m);
        break;
    }
    nodes.set(token, node);
    return node;
  };

  const resolvedLines = resolveSidebarRowLines({
    lines: layout,
    titleLine,
    keepLines: layout.keepLines,
    hasContent: (token) => {
      if (token.id === "projectIcon") return props.hasProjectIcon;
      if (token.id === "projectName") return props.projectName !== null;
      if (token.id === "time") return props.hasTime;
      if (token.id === "title") return true;
      return itemNode(token, false) !== null;
    },
  });

  const slotTime = layout.top.at(-1)?.id === "time" ? layout.top.at(-1) : undefined;
  const iconCount = Math.max(1, props.projectIconCount ?? 1);
  const projectIconWidth = iconCount * SIDEBAR_PROJECT_ICON_SIZE + Math.max(0, iconCount - 1) * 2;
  const titleTextInset =
    props.hasProjectIcon &&
    layout[titleLine]
      .slice(
        0,
        layout[titleLine].findIndex((token) => token.id === "title"),
      )
      .some((token) => token.id === "projectIcon")
      ? projectIconWidth + TITLE_LINE_GAP
      : 0;

  const visibleLines = VISIBLE_ROW_LINES.filter((line) => resolvedLines[line] !== null);
  const singleTruncatedTitleLine =
    visibleLines.length === 1 &&
    visibleLines[0] === titleLine &&
    !titleWraps &&
    layout.keepLines.length === 0 &&
    !props.belowTitle;

  const renderItems = (tokens: ReadonlyArray<SidebarRowToken>, onTitleLine: boolean) =>
    tokens.map((token) => {
      const node = itemNode(token, onTitleLine);
      if (node === null) return null;
      if (token.id === "spacer") {
        return <View key={token.key} className="flex-1" />;
      }
      const grows = token.id === "title" && !tokens.some((other) => other.id === "spacer");
      const alignToTitleFirstLine = onTitleLine && titleWraps && token.id !== "title";
      return (
        <View
          key={token.key}
          className={cn(
            token.id === "title" ? "min-w-12" : "min-w-0",
            grows ? "flex-1" : isTextItem(token) ? "shrink" : "shrink-0",
            alignToTitleFirstLine && "justify-center",
          )}
          style={alignToTitleFirstLine ? { minHeight: metrics.titleLineHeight } : undefined}
        >
          {node}
        </View>
      );
    });

  return (
    <View className={cn("min-h-[48px] justify-center py-2.5", props.sidebar ? "px-3" : "px-5")}>
      {visibleLines.map((line, visibleIndex) => {
        const tokens = resolvedLines[line]!;
        const isTitleLine = line === titleLine;
        const lineIndex = VISIBLE_ROW_LINES.indexOf(line);
        const shown =
          line === "top" && slotTime ? tokens.filter((token) => token !== slotTime) : tokens;
        const trailing = line === "top" && slotTime ? itemNode(slotTime, isTitleLine) : null;
        return (
          <View key={line}>
            <View
              className={cn(
                "flex-row",
                isTitleLine ? "gap-3" : "gap-2",
                visibleIndex > 0 && "mt-1",
                isTitleLine && titleWraps ? "items-start" : "items-center",
              )}
              style={
                singleTruncatedTitleLine
                  ? undefined
                  : {
                      minHeight: isTitleLine ? metrics.titleLineHeight : metrics.metadataLineHeight,
                      paddingLeft: lineIndex > titleLineIndex ? titleTextInset : 0,
                    }
              }
            >
              {renderItems(shown, isTitleLine)}
              {trailing !== null ? (
                <View
                  className={cn("ml-auto shrink-0", isTitleLine && titleWraps && "justify-center")}
                  style={
                    isTitleLine && titleWraps ? { minHeight: metrics.titleLineHeight } : undefined
                  }
                >
                  {trailing}
                </View>
              ) : null}
            </View>
            {isTitleLine && props.belowTitle ? (
              <View
                className="mt-1"
                style={titleTextInset > 0 ? { paddingLeft: titleTextInset } : undefined}
              >
                {props.belowTitle}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
