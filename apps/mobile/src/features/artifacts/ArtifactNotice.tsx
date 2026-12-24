import { useGT } from "gt-react-native";
import { View } from "react-native";

import { EmptyState } from "../../components/ui/EmptyState";

/** In place of an artifact that can't be shown. */
export function ArtifactNotice(props: {
  readonly title: string;
  readonly detail?: string;
  readonly onRetry?: () => void;
}) {
  const gt = useGT();
  return (
    <View className="flex-1 justify-center">
      <EmptyState
        variant="plain"
        title={props.title}
        detail={props.detail ?? ""}
        actionLabel={props.onRetry ? gt`Retry` : undefined}
        onAction={props.onRetry}
      />
    </View>
  );
}
