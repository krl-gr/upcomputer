import { useAtomValue } from "@effect/atom-react";
import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react-native";
import { useEffect, useRef } from "react";
import { View } from "react-native";

import { ComposerInlineControl } from "../../components/ComposerToolbar";
import { SymbolView } from "../../components/ui/AppSymbol";
import * as Dialog from "../../components/ui/Dialog";
import { useEnvironmentServerConfig } from "../../state/entities";
import { environmentThreadShells } from "../../state/threads";
import { updateComposerDraftSettings, useComposerDraft } from "../../state/use-composer-drafts";
import { ThreadGroupIcon } from "../threads/ThreadGroupEditSheet";

/** The group a new thread starts in, above the composer. A tap offers to start without it. */
export function DraftThreadGroupChip(props: {
  readonly draftKey: string | null;
  readonly environmentId: EnvironmentId;
  /** The group this composer was opened for. */
  readonly initialGroup: ThreadGroup | undefined;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  const { draftKey, initialGroup } = props;
  const stored = useComposerDraft(draftKey).threadGroup;
  const groupsOff =
    useEnvironmentServerConfig(props.environmentId)?.settings.threadGroupsEnabled === false;
  const live = useAtomValue(environmentThreadShells.threadShellsAtom, (threads) =>
    stored ? currentThreadGroup(threads, stored.id) : null,
  );
  const applied = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores the route's group once the project choice has created the draft
  useEffect(() => {
    if (applied.current || !initialGroup || draftKey === null) return;
    applied.current = true;
    updateComposerDraftSettings(draftKey, { threadGroup: initialGroup });
  }, [draftKey, initialGroup]);

  const group = live ?? stored;
  if (!group || groupsOff || draftKey === null) return null;
  const { icon } = group;
  return (
    <View className="flex-row px-2">
      <ComposerInlineControl
        accessibilityLabel={gt`Group: ${{ name: group.name }}`}
        accessibilityHint={gt`Offers to start the thread without a group`}
        disabled={props.disabled}
        renderIcon={(size) =>
          icon ? (
            <ThreadGroupIcon icon={icon} size={size} />
          ) : (
            <SymbolView name="folder" size={size} tintColorClassName="accent-icon-muted" />
          )
        }
        label={group.name}
        maxWidth="100%"
        showChevron={false}
        onPress={() =>
          void Dialog.choose(group.name, [
            {
              text: gt`Start without a group`,
              onPress: () => updateComposerDraftSettings(draftKey, { threadGroup: undefined }),
            },
          ])
        }
      />
    </View>
  );
}
