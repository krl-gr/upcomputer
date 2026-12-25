import { COMPOSER_CONTEXT_PREVIEW_COMMENT_MAX_CHARS } from "@t3tools/contracts/composerContext";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { ArtifactCapsule } from "./ArtifactPill";

const FIELD = {
  minHeight: 52,
  borderRadius: 26,
  flexDirection: "row",
  alignItems: "flex-end",
  paddingLeft: 18,
  paddingRight: 7,
  paddingVertical: 7,
} as const;

/** The note about the part of the page the person picked; Attach puts it into the composer. */
export function ArtifactNoteField(props: {
  /** What was picked, as the page names it. */
  readonly element: string;
  readonly onAttach: (comment: string) => void;
}) {
  const gt = useGT();
  const [comment, setComment] = useState("");
  return (
    <ArtifactCapsule style={FIELD}>
      <TextInput
        autoFocus
        multiline
        accessibilityLabel={gt`Note about ${{ element: props.element }}`}
        placeholder={gt`Describe the change…`}
        placeholderTextColorClassName="accent-foreground-muted"
        maxLength={COMPOSER_CONTEXT_PREVIEW_COMMENT_MAX_CHARS}
        value={comment}
        onChangeText={setComment}
        className="max-h-28 min-h-0 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-2 text-[17px] text-foreground"
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => props.onAttach(comment)}
        className="h-[38px] justify-center rounded-full bg-primary px-4 active:opacity-80"
      >
        <Text className="text-[15px] font-t3-medium text-primary-foreground">
          {gt({ context: "button: add the note to the message" })`Attach`}
        </Text>
      </Pressable>
    </ArtifactCapsule>
  );
}
