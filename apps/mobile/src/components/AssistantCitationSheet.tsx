import {
  ASSISTANT_CITATION_CONTEXT_LENGTH,
  ASSISTANT_CITATION_MAX_COMMENT_LENGTH,
  type AssistantCitation,
  isTaskOutputCitation,
} from "@t3tools/contracts/assistantCitations";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isTaskTitleCitation } from "@t3tools/shared/taskTitleCitation";
import { type ReactNode, useState } from "react";
import { T, useGT } from "gt-react-native";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useResolveClassNames } from "uniwind";
import { ContentUnderBarsContext } from "../features/bots/chat/contentUnderBars";
import { useAppearancePreferences } from "../features/settings/appearance/AppearancePreferencesProvider";
import { useOpenTask } from "../features/tasks/openTask";
import { useOpenLinkedThread } from "../features/threads/useOpenLinkedThread";
import { requestThreadMessageJump } from "../features/threads/threadMessageJump";
import { cn } from "../lib/cn";
import { contextChipAccent, contextChipPresentation } from "../lib/composerChipPresentation";
import { copyTextWithHaptic } from "../lib/copyTextWithHaptic";
import { SymbolView, type AppSymbolName } from "./ui/AppSymbol";
import { AppText as Text, AppTextInput as TextInput } from "./ui/AppText";
import { Button } from "./ui/Button";
import { Sheet } from "./ui/Sheet";

/** A longer passage opens folded, without the words around the quote, so Done stays on screen. */
const FOLDED_LINES = 2;
const UNFOLDED_CHARS = 130;

const flat = (text: string) => text.replace(/\s+/g, " ");

/** The words before the quote; a word the stored context cuts in half is left out. */
function contextBefore({ prefix, start }: AssistantCitation) {
  const text = flat(prefix);
  if (start <= prefix.length) return text.trimStart();
  const space = text.indexOf(" ");
  return `…${space < 0 || space === text.length - 1 ? text : text.slice(space + 1)}`;
}

function contextAfter({ suffix }: AssistantCitation) {
  const text = flat(suffix);
  // One less: the context gives up a character that would split an emoji.
  if (suffix.length < ASSISTANT_CITATION_CONTEXT_LENGTH - 1) return text.trimEnd();
  const space = text.lastIndexOf(" ");
  return `${space <= 0 ? text : text.slice(0, space)}…`;
}

export function AssistantCitationSheet(props: {
  readonly citation: AssistantCitation;
  readonly onClose: () => void;
  readonly onRemove?: () => void;
  readonly onCommentChange?: (comment: string) => void;
  readonly canChangeComment?: (comment: string) => boolean;
}) {
  const gt = useGT();
  const openLinkedThread = useOpenLinkedThread();
  const openTask = useOpenTask();
  const { citation, onRemove } = props;
  const [comment, setComment] = useState(citation.comment ?? "");
  const [open, setOpen] = useState(true);
  const commentChanged = comment.trim() !== (citation.comment ?? "");
  const commentTooLong = commentChanged && props.canChangeComment?.(comment) === false;
  const close = () => {
    if (commentTooLong) return;
    if (props.onCommentChange && commentChanged) {
      props.onCommentChange(comment);
    }
    props.onClose();
  };
  const goToSource = () => {
    if (commentTooLong) return;
    close();
    if (isTaskOutputCitation(citation)) {
      openTask({
        environmentId: citation.environmentId,
        taskId: citation.taskId,
        title: citation.taskTitle,
      });
      return;
    }
    requestThreadMessageJump(scopedThreadKey(citation), citation.messageId);
    openLinkedThread(citation);
  };
  return (
    // The sheet covers a bot chat's floating controls, so it keeps the card other sheets have.
    <ContentUnderBarsContext value={null}>
      <Sheet
        open={open}
        title={gt({ context: "noun, a quoted passage" })`Quote`}
        closeIcon="xmark"
        onClose={close}
        dismissDisabled={commentTooLong}
      >
        <QuoteSheetBody>
          <QuotedPassage citation={citation} />
          <View className="flex-row gap-2">
            <QuoteAction
              icon="arrow.up.right"
              label={isTaskOutputCitation(citation) ? gt`Open task` : gt`Go to message`}
              onPress={goToSource}
            />
            <QuoteAction
              icon="doc.on.doc"
              label={gt({ context: "verb" })`Copy`}
              accessibilityLabel={gt`Copy quote`}
              onPress={() => copyTextWithHaptic(citation.text)}
            />
            {onRemove ? (
              <QuoteAction
                icon="trash"
                danger
                label={gt`Remove`}
                accessibilityLabel={gt`Remove from draft`}
                onPress={onRemove}
              />
            ) : null}
          </View>
          {props.onCommentChange ? (
            // Done follows the comment: at half height, Android lays the sheet's end out of sight.
            <View className="gap-2">
              <TextInput
                accessibilityLabel={gt`Comment on quote`}
                placeholder={gt`Add an optional comment…`}
                placeholderTextColorClassName="accent-foreground-muted"
                multiline
                maxLength={ASSISTANT_CITATION_MAX_COMMENT_LENGTH}
                value={comment}
                onChangeText={setComment}
                className="max-h-40 min-h-20 rounded-[20px] border-0 bg-grouped-card px-4 py-3"
                style={{ textAlignVertical: "top" }}
              />
              {commentTooLong ? (
                <Text
                  textRole="footnote"
                  accessibilityRole="alert"
                  className="px-4 text-danger-foreground"
                >
                  <T>
                    This comment makes the message too long to send. Shorten it to save and close.
                  </T>
                </Text>
              ) : null}
              <View className="pt-2">
                <Button
                  fullWidth
                  tone="contrast"
                  label={gt`Done`}
                  disabled={commentTooLong}
                  onPress={() => setOpen(false)}
                />
              </View>
            </View>
          ) : citation.comment ? (
            <View className="gap-1 px-1">
              <Text textRole="footnote" className="font-t3-medium text-foreground-muted">
                {gt({ context: "noun" })`Comment`}
              </Text>
              <Text selectable textRole="body" className="text-foreground">
                {citation.comment}
              </Text>
            </View>
          ) : null}
        </QuoteSheetBody>
      </Sheet>
    </ContentUnderBarsContext>
  );
}

function QuoteSheetBody(props: { readonly children: ReactNode }) {
  // Read inside the sheet, whose safe area is the window's and not the page's.
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior={Platform.OS === "ios" ? "automatic" : "never"}
      automaticallyAdjustKeyboardInsets
      // As in SheetFormScrollView: with "handled" on iOS, the first tap on Done only closes the keyboard.
      keyboardShouldPersistTaps={Platform.OS === "ios" ? "always" : "handled"}
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
      contentContainerClassName="gap-4 px-5 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) }}
    >
      {props.children}
    </ScrollView>
  );
}

/** The quote as its chip marks it: the chip's color, where it is from, and the words around it. */
function QuotedPassage({ citation }: { readonly citation: AssistantCitation }) {
  const gt = useGT();
  const { themeVariables } = useAppearancePreferences();
  const before = contextBefore(citation);
  const after = contextAfter(citation);
  const long =
    before.length + citation.text.length + after.length > UNFOLDED_CHARS ||
    citation.text.split("\n").length > FOLDED_LINES;
  const [folded, setFolded] = useState(long);
  const accent = contextChipAccent(
    contextChipPresentation("citation").accent,
    themeVariables,
    themeVariables["--color-foreground"],
  );
  const wholeTask = isTaskTitleCitation(citation);
  return (
    <View className="flex-row gap-3 px-1">
      <View className="w-[3px] rounded-full" style={{ backgroundColor: accent }} />
      <View className="min-w-0 flex-1 gap-0.5 py-0.5">
        <Text
          numberOfLines={1}
          textRole="footnote"
          className="font-t3-medium text-foreground-muted"
        >
          {!isTaskOutputCitation(citation)
            ? gt`Message`
            : wholeTask
              ? gt`Task`
              : gt`Task: ${{ title: citation.taskTitle }}`}
        </Text>
        <Text
          selectable={!folded}
          numberOfLines={folded ? FOLDED_LINES : undefined}
          textRole="body"
          className="text-foreground-muted"
        >
          {folded ? null : before}
          <Text className="font-t3-medium text-foreground">{citation.text}</Text>
          {folded ? null : after}
        </Text>
        {long ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            className="self-start pt-1 active:opacity-70"
            onPress={() => setFolded(!folded)}
          >
            <Text textRole="footnote" className="font-t3-medium text-foreground-muted">
              {folded ? gt`Show more` : gt`Show less`}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function QuoteAction(props: {
  readonly icon: AppSymbolName;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly danger?: boolean;
  readonly onPress: () => void;
}) {
  const ripple = useResolveClassNames("bg-subtle-strong");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      android_ripple={{ color: ripple.backgroundColor }}
      onPress={props.onPress}
      className="min-h-16 min-w-0 flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-[20px] border-continuous bg-grouped-card px-2 py-2.5 ios:active:opacity-70"
    >
      <SymbolView
        name={props.icon}
        size={20}
        type="monochrome"
        weight="regular"
        tintColorClassName={props.danger ? "accent-danger-foreground" : "accent-icon"}
      />
      <Text
        textRole="label"
        className={cn(
          "text-center font-t3-medium",
          props.danger ? "text-danger-foreground" : "text-foreground",
        )}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}
