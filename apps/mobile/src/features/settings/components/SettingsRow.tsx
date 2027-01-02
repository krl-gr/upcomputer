import { useNavigation, useRoute } from "@react-navigation/native";
import { use, type ComponentProps } from "react";
import { Platform, View } from "react-native";

import { ListRow } from "../../../components/ui/ListRow";
import { ListRowLayout } from "../../../components/ui/ListRowLayout";
import { RowPressable } from "../../../components/ui/RowPressable";
import { cn } from "../../../lib/cn";
import { useSelectedRowColor } from "../../home/sidebar/sidebarSurface";
import type { SettingsLegalDocumentTarget, SettingsPageTarget } from "./settings-page-targets";
import { SelectedSettingsRowContext, SettingsSidebarContext } from "./SettingsSection";
import { openSettings, pushSettingsPage, selectedSettingsRowTarget } from "../settings-navigation";
import { settingsNavTrack } from "../../observability/settingsNavTrack";

export function SettingsRow(props: {
  readonly disabled?: boolean;
  readonly icon: ComponentProps<typeof ListRow>["icon"];
  readonly label: string;
  readonly value?: string;
  /** One line under the label, such as which environment can't change. */
  readonly note?: string | undefined;
  readonly valuePosition?: "below" | "trailing";
  readonly target?: SettingsPageTarget;
  readonly fullScreenTarget?: SettingsLegalDocumentTarget;
  readonly onPress?: () => void;
  /** A code-shaped name that tap analytics reports for this row, such as `settings.nav.voice`. */
  readonly track?: string;
}) {
  const navigation = useNavigation();
  const sidebar = use(SettingsSidebarContext);
  const selectedColor = useSelectedRowColor();
  const selectedRowRef = use(SelectedSettingsRowContext);
  // The Settings list opens pages in place of the detail column; a page's own rows push below.
  const inList = ["Home", "Settings"].includes(useRoute().name);
  const valueBelow =
    props.valuePosition === "below" ||
    (props.valuePosition === undefined && Platform.OS === "android");
  const content = {
    icon: props.icon,
    label: props.label,
    description: props.note ?? (valueBelow ? props.value : undefined),
    oneLine: props.note !== undefined,
    detail: valueBelow ? undefined : props.value,
    disabled: props.disabled,
  };
  const track = props.track ?? (props.target ? settingsNavTrack(props.target) : undefined);
  const onPress = () => {
    if (props.target) {
      if (inList) openSettings(navigation, props.target);
      else pushSettingsPage(navigation, props.target);
    } else if (props.fullScreenTarget) {
      navigation.navigate(props.fullScreenTarget);
    } else {
      props.onPress?.();
    }
  };
  if (sidebar) {
    const selected =
      props.target !== undefined && props.target === selectedSettingsRowTarget(sidebar.selected);
    const row = (
      <RowPressable
        accessibilityRole="button"
        accessibilityLabel={[props.label, props.value].filter(Boolean).join(", ")}
        accessibilityState={{ disabled: Boolean(props.disabled), selected }}
        disabled={props.disabled}
        onPress={onPress}
        track={track}
        className={cn("rounded-2xl", selected && !selectedColor && "bg-thread-selected")}
        style={selected && selectedColor ? { backgroundColor: selectedColor } : undefined}
      >
        <ListRowLayout {...content} />
      </RowPressable>
    );
    if (!selectedRowRef) return row;
    return (
      <View ref={selected ? selectedRowRef : null} collapsable={false}>
        {row}
      </View>
    );
  }
  return <ListRow {...content} onPress={onPress} track={track} />;
}
