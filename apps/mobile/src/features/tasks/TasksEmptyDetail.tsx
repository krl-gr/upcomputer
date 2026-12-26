import { useGT } from "gt-react-native";
import { View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useTasksPreferences } from "./tasksPreferences";

/** The page beside the Tasks list while nothing in it is open. */
export function TasksEmptyDetail() {
  const gt = useGT();
  const automations = useTasksPreferences().view === "automations";
  return (
    <ScreenContent surface="screen">
      <View className="flex-1 items-center justify-center bg-screen px-10">
        <View className="max-w-[360px] items-center gap-3">
          <SymbolView
            name="sidebar.left"
            size={34}
            tintColorClassName="accent-icon-subtle"
            type="hierarchical"
          />
          <Text className="text-center text-xl font-t3-bold">
            {automations ? gt`Select an automation` : gt`Select a task`}
          </Text>
          <Text className="text-center text-base text-foreground-muted">
            {automations
              ? gt`Choose an automation from the sidebar or create a new one.`
              : gt`Choose a task from the sidebar or create a new one.`}
          </Text>
        </View>
      </View>
    </ScreenContent>
  );
}
