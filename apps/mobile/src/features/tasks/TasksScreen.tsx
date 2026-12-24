import { use } from "react";

import { usePaneRole } from "../../components/ui/Pane";
import { NativePrimaryColumnContext } from "../../native/v5-workspace-context";
import { AutomationsView } from "./automations/AutomationsView";
import { useTasksPreferences } from "./tasksPreferences";
import { useTasksEnvironment } from "./useTasksEnvironment";
import { WorkerTasksView } from "./WorkerTasksView";

/**
 * The Tasks tab: the desktop's Worker tasks and Automations for one computer. The header's filters
 * screen picks the view, the computer and the filters; the phone remembers them.
 */
export function TasksScreen(props: { readonly sidebar?: boolean } = {}) {
  const primaryColumn = use(NativePrimaryColumnContext);
  const { view } = useTasksPreferences();
  const { environmentId, environment, connected } = useTasksEnvironment();
  const paneRole = usePaneRole();
  const sidebar = props.sidebar === true || (primaryColumn !== null && paneRole === "sidebar");
  const shared = { environmentId, environment, connected, sidebar };
  switch (view) {
    case "automations":
      return <AutomationsView {...shared} />;
    case "workers":
      return <WorkerTasksView {...shared} />;
  }
}
