import type { ArtifactGuestStatus } from "@t3tools/tasks-client/artifacts/guestLinks";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useGuestLabel } from "./artifactGuest";

/** Marks an artifact a guest can open, or one that waits for the owner's decision. */
export function ArtifactGuestMark(props: { readonly status: ArtifactGuestStatus | null }) {
  const label = useGuestLabel(props.status);
  return label === null ? null : (
    <View className="min-w-0 shrink flex-row items-center gap-1">
      <UpIcon name="user-circle" size={15} tintColorClassName="accent-icon" />
      <Text numberOfLines={1} className="min-w-0 shrink text-sm text-foreground">
        {label}
      </Text>
    </View>
  );
}
