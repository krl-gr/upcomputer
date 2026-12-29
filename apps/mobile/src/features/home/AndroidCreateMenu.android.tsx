import { useNavigation } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewInstance } from "react-native";

import { UpIcon, type UpIconName } from "../../components/up-icons/UpIcon";
import { AppText } from "../../components/ui/AppText";
import { OverlayPortal } from "../../components/ui/OverlayPortal";
import { useHardwareBack } from "../../lib/backHandler";
import { useProjects } from "../../state/entities";
import { useWorkspaceState } from "../../state/workspace";
import { useBotSections } from "../bots/botsData";
import {
  chooseTasksEnvironment,
  newWorkerTaskParams,
  tasksEnvironments,
} from "../tasks/taskListState";
import { useTasksAccess } from "../tasks/tasksRpc";
import { useTasksPreferences } from "../tasks/tasksPreferences";
import { trackedPress } from "../observability/uiAnalytics";

interface CreateChoice {
  readonly id: string;
  readonly label: string;
  readonly icon: UpIconName;
  readonly disabled: boolean;
  /** The choice's tap name: desktop's for a bot or a task. */
  readonly track: string;
  readonly onPress: () => void;
}

/**
 * What Chats can start, as the iPhone starts them from its group headers: a chat, a bot on the
 * first computer the Bots group shows, and a worker task on the computer and in the project
 * Tasks shows.
 */
function useCreateChoices(onNewChat: () => void): ReadonlyArray<CreateChoice> {
  const gt = useGT();
  const navigation = useNavigation();
  const { environments } = useWorkspaceState();
  const connected = environments
    .filter((environment) => environment.connectionState === "connected")
    .map((environment) => environment.environmentId);
  const botEnvironmentId = useBotSections(connected)[0]?.environmentId ?? null;
  const preferences = useTasksPreferences();
  const projects = useProjects();
  const taskEnvironmentId = chooseTasksEnvironment(
    tasksEnvironments(environments),
    preferences.environmentId as EnvironmentId | null,
  );
  const taskAccess = useTasksAccess(taskEnvironmentId);
  const canCreateTask =
    taskEnvironmentId !== null &&
    connected.includes(taskEnvironmentId) &&
    taskAccess?.canMutateTasks === true;
  return [
    {
      id: "chat",
      label: gt`New chat`,
      icon: "message",
      disabled: false,
      track: "fab.new_thread",
      onPress: onNewChat,
    },
    {
      id: "bot",
      label: gt`New bot`,
      icon: "robot",
      disabled: botEnvironmentId === null,
      track: "bots.create",
      onPress: () =>
        botEnvironmentId !== null &&
        navigation.navigate("BotSettings", { environmentId: String(botEnvironmentId) }),
    },
    {
      id: "task",
      label: gt`New task`,
      icon: "circle-check",
      disabled: !canCreateTask,
      track: "tasks.create",
      onPress: () =>
        taskEnvironmentId !== null &&
        navigation.navigate(
          "TaskCreate",
          newWorkerTaskParams(taskEnvironmentId, preferences.workerFilters, projects),
        ),
    },
  ];
}

type Frame = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/**
 * Material's FAB menu: the FAB opens New chat, New bot and New task as pills stacked above it,
 * and turns into Close. Fills the FAB's positioned parent; `fab` places the FAB in it.
 */
export function AndroidCreateMenu(props: {
  readonly fab: { readonly right: number; readonly bottom: number; readonly size: number };
  readonly onNewChat: () => void;
  /** The FAB; it hides while the menu is open, where Close takes its place. */
  readonly children: (open: () => void, menuOpen: boolean) => ReactNode;
}) {
  const gt = useGT();
  const choices = useCreateChoices(props.onNewChat);
  const [containerNode, setContainerNode] = useState<ViewInstance | null>(null);
  const [container, setContainer] = useState<Frame | null>(null);
  const [hostNode, setHostNode] = useState<ViewInstance | null>(null);
  const [host, setHost] = useState<Frame | null>(null);
  const close = () => {
    setContainer(null);
    setHost(null);
  };
  const open = trackedPress("button", "fab.create", () =>
    containerNode?.measureInWindow((x, y, width, height) => setContainer({ x, y, width, height })),
  );
  // The menu is laid out over the button's place at opening, which a turned or resized window moves.
  const { width, height } = useWindowDimensions();
  const windowSize = `${width}x${height}`;
  const [openedIn, setOpenedIn] = useState(windowSize);
  if (openedIn !== windowSize) {
    setOpenedIn(windowSize);
    close();
  }
  useHardwareBack(container !== null, () => {
    close();
    return true;
  });
  const choose = (choice: CreateChoice) => {
    close();
    trackedPress("menuitem", choice.track, choice.onPress)();
  };
  // The FAB's frame in the overlay host's coordinates.
  const fab =
    container && host
      ? {
          left: container.x - host.x + container.width - props.fab.right - props.fab.size,
          top: container.y - host.y + container.height - props.fab.bottom - props.fab.size,
        }
      : null;

  return (
    <View
      ref={setContainerNode}
      collapsable={false}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {props.children(open, container !== null)}
      {container ? (
        <OverlayPortal>
          <View
            ref={setHostNode}
            collapsable={false}
            style={StyleSheet.absoluteFill}
            onLayout={() =>
              hostNode?.measureInWindow((x, y, width, height) => setHost({ x, y, width, height }))
            }
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Close`}
              onPress={close}
              className="absolute inset-0 bg-backdrop"
            />
            {host && fab ? (
              <>
                <View
                  className="absolute items-end gap-3"
                  style={{
                    left: 16,
                    right: host.width - fab.left - props.fab.size,
                    bottom: host.height - fab.top + 12,
                  }}
                >
                  {choices.map((choice) => (
                    <Pressable
                      key={choice.id}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: choice.disabled }}
                      accessibilityLabel={choice.label}
                      disabled={choice.disabled}
                      onPress={() => choose(choice)}
                      android_ripple={{ color: RIPPLE, foreground: true }}
                      className="h-14 flex-row items-center gap-3 overflow-hidden rounded-full bg-primary pl-5 pr-6"
                      style={{ opacity: choice.disabled ? 0.45 : 1 }}
                    >
                      <UpIcon
                        name={choice.icon}
                        size={22}
                        tintColorClassName="accent-primary-foreground"
                      />
                      <AppText className="text-base font-t3-medium text-primary-foreground">
                        {choice.label}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={gt`Close`}
                  onPress={close}
                  android_ripple={{ color: RIPPLE, foreground: true }}
                  className="absolute items-center justify-center overflow-hidden rounded-full bg-primary"
                  style={{
                    left: fab.left,
                    top: fab.top,
                    width: props.fab.size,
                    height: props.fab.size,
                  }}
                >
                  <UpIcon name="close" size={24} tintColorClassName="accent-primary-foreground" />
                </Pressable>
              </>
            ) : null}
          </View>
        </OverlayPortal>
      ) : null}
    </View>
  );
}

const RIPPLE = "rgba(255,255,255,0.24)";
