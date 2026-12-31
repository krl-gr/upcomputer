import { type StaticScreenProps, usePreventRemove } from "@react-navigation/native";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import { ArtifactId } from "@t3tools/tasks-contracts/v1";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Platform, Share, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { useDeadlinePassed } from "../../lib/clock";
import { tryCopyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { PullRequestSheetContent } from "../pull-requests/PullRequestSheetContent";
import { messageOf } from "./artifactActions";
import { artifactStore, useArtifact } from "./artifactData";
import { useArtifactGuestStatus, useCanShareArtifacts } from "./artifactGuest";

export type ArtifactShareParams = {
  readonly environmentId: string;
  readonly artifactId: string;
};

type Creation =
  | { readonly status: "idle" | "creating" }
  | { readonly status: "created"; readonly url: string }
  | { readonly status: "failed"; readonly message: string };

/** The artifact's version of the chat's "Share with guest". */
export function ArtifactShareScreen({ route }: StaticScreenProps<ArtifactShareParams>) {
  const gt = useGT();
  const { artifact } = useArtifact({
    environmentId: EnvironmentId.make(route.params.environmentId),
    id: ArtifactId.make(route.params.artifactId),
  });
  const [creation, setCreation] = useState<Creation>({ status: "idle" });
  const creating = creation.status === "creating";
  // The link is shown only once, so closing the sheet before it arrives would lose it.
  usePreventRemove(creating, () => {});
  return (
    <PullRequestSheetContent
      title={gt`Share with guest`}
      subtitle={artifact?.title ?? ""}
      busy={creating}
    >
      {creation.status === "created" ? (
        <CreatedLink url={creation.url} />
      ) : artifact ? (
        <CreateLink artifact={artifact} creation={creation} onCreation={setCreation} />
      ) : null}
    </PullRequestSheetContent>
  );
}

function CreateLink(props: {
  readonly artifact: ScopedArtifact;
  readonly creation: Creation;
  readonly onCreation: (creation: Creation) => void;
}) {
  const gt = useGT();
  const { artifact, creation, onCreation } = props;
  const status = useArtifactGuestStatus(artifact);
  const canShare = useCanShareArtifacts(artifact.environmentId);
  // The new link would drop what the last guest did, so the owner decides on that first.
  const undecided = status?.kind === "changed";
  const create = () => {
    onCreation({ status: "creating" });
    void artifactStore.createGuestLink(artifact).then(
      (url) => onCreation({ status: "created", url }),
      (cause: unknown) => onCreation({ status: "failed", message: messageOf(cause) }),
    );
  };
  return (
    <>
      <Text className="text-sm leading-normal text-foreground-secondary">
        <T>
          The guest opens this artifact in a browser and can use it: tick, choose and type. What
          they do is kept apart from yours until you keep or discard it. They see nothing else and
          can&apos;t start an agent.
        </T>
      </Text>
      <Text className="text-sm text-foreground">
        {undecided
          ? gt`Keep or discard what the last guest did, then make a new link.`
          : status
            ? gt`A new link ends the current one.`
            : gt`The link works once and expires in 24 hours.`}
      </Text>
      {creation.status === "failed" ? (
        <Text accessibilityRole="alert" className="text-sm text-danger-foreground">
          {creation.message}
        </Text>
      ) : null}
      <Button
        label={creation.status === "creating" ? gt`Creating link…` : gt`Create link`}
        tone="contrast"
        fullWidth
        loading={creation.status === "creating"}
        disabled={!canShare || undecided}
        onPress={create}
      />
    </>
  );
}

function CreatedLink({ url }: { readonly url: string }) {
  const gt = useGT();
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const copyFeedbackEnded = useDeadlinePassed(copiedAt === null ? null : copiedAt + 1200);
  const copied = copiedAt !== null && !copyFeedbackEnded;
  const copy = async () => {
    if (await tryCopyTextWithHaptic(url, { target: "guest link" })) setCopiedAt(Date.now());
    else Dialog.alert(gt`Could not copy`, gt`Try again.`);
  };
  const share = () => {
    // Android ignores `url`; iOS turns a `message` URL into plain text instead of a link preview.
    Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() =>
      Dialog.alert(gt`Could not share the link`, gt`Copy it instead.`),
    );
  };
  return (
    <>
      <View className="gap-2">
        <View className="rounded-2xl border border-input-border bg-input px-3.5 py-3">
          <Text selectable numberOfLines={3} className="text-sm text-foreground">
            {url}
          </Text>
        </View>
        <Text className="px-1 text-xs text-foreground-muted">
          <T>Send it to one person. It works once and expires in 24 hours.</T>
        </Text>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button
            label={copied ? gt`Copied` : gt`Copy`}
            icon={copied ? "checkmark" : "doc.on.doc"}
            fullWidth
            onPress={() => void copy()}
          />
        </View>
        <View className="flex-1">
          <Button
            label={gt`Share`}
            icon="square.and.arrow.up"
            tone="contrast"
            fullWidth
            onPress={share}
          />
        </View>
      </View>
    </>
  );
}
