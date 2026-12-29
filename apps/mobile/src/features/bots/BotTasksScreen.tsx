import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { TaskThreadTasksResult } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { EmptyState } from "../../components/ui/EmptyState";
import { useWorkspaceState } from "../../state/workspace";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { PullRequestSheetContent } from "../pull-requests/PullRequestSheetContent";
import { taskRunCounts } from "../tasks/taskPresentation";
import { readTasksClient, useTasksAccess } from "../tasks/tasksRpc";
import { ThreadRunCountNumbers } from "../tasks/ThreadRunCounts";

/** The desktop's tasks menu of a chat shows as many. */
const THREAD_TASKS_LIMIT = 50;

export type BotTasksParams = {
  readonly environmentId: string;
  readonly threadId: string;
  readonly name: string;
};

type TasksLoad =
  | { readonly state: "loading" }
  | { readonly state: "ready"; readonly tasks: TaskThreadTasksResult["tasks"] }
  | { readonly state: "error"; readonly error: string };

/** The tasks of a bot's chat, as the desktop's Tasks menu of the bot lists them. */
export function BotTasksScreen({ route }: StaticScreenProps<BotTasksParams>) {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const environmentId = EnvironmentId.make(route.params.environmentId);
  const threadId = ThreadId.make(route.params.threadId);
  const { environments } = useWorkspaceState();
  const environment = environments.find((entry) => entry.environmentId === environmentId);
  const connected = environment?.connectionState === "connected";
  const access = useTasksAccess(connected ? environmentId : null);
  const readable = access?.canReadTasks === true;
  const [load, setLoad] = useState<TasksLoad>({ state: "loading" });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- one read of the chat's tasks per opening, from its computer
  useEffect(() => {
    if (!readable) return;
    let cancelled = false;
    readTasksClient(environmentId)
      .tasks.threadTasks({ threadId, limit: THREAD_TASKS_LIMIT })
      .then(
        ({ tasks }): TasksLoad => ({ state: "ready", tasks }),
        (cause: unknown): TasksLoad => ({
          state: "error",
          error: cause instanceof Error ? cause.message : String(cause),
        }),
      )
      .then((next) => {
        if (!cancelled) setLoad(next);
      });
    return () => {
      cancelled = true;
    };
  }, [readable, environmentId, threadId]);

  return (
    <PullRequestSheetContent
      title={gt`Tasks for ${{ name: route.params.name }}`}
      subtitle={environment?.environmentLabel ?? ""}
    >
      {!connected ? (
        <EmptyState
          title={gt`Computer offline`}
          detail={gt`Reconnect to see this bot's tasks.`}
          variant="plain"
        />
      ) : load.state === "loading" &&
        (access?.availability === "failed" || access?.availability === "unavailable") ? (
        <EmptyState
          title={gt`Couldn't load tasks`}
          detail={
            access.availability === "unavailable"
              ? gt`Update this computer's Up.computer to see its tasks here.`
              : ""
          }
          variant="plain"
        />
      ) : load.state === "loading" ? (
        <AppActivityIndicator
          className="my-8"
          colorClassName="accent-icon"
          accessibilityLabel={gt`Loading tasks`}
        />
      ) : load.state === "error" ? (
        <EmptyState title={gt`Couldn't load tasks`} detail={load.error} variant="plain" />
      ) : load.tasks.length === 0 ? (
        <EmptyState
          title={gt`No tasks yet`}
          detail={gt`Tasks that ${{ name: route.params.name }} creates show here.`}
          variant="plain"
        />
      ) : (
        <View className="overflow-hidden rounded-[20px] bg-grouped-card">
          {load.tasks.map((task) => {
            const counts = taskRunCounts(task.runCounts, messages, task.status);
            return (
              <Pressable
                key={task.id}
                accessibilityRole="button"
                accessibilityLabel={[
                  task.title,
                  counts.length > 0
                    ? gt`Runs: ${{ counts: counts.map((count) => `${count.label} ${count.count}`).join(", ") }}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
                onPress={() => {
                  navigation.goBack();
                  selectDetail({
                    name: "Task",
                    params: {
                      environmentId: String(environmentId),
                      taskId: String(task.id),
                      title: task.title,
                    },
                  });
                }}
                className="min-h-[48px] flex-row items-center gap-3 px-4 py-3 active:bg-row-hover"
              >
                <Text className="min-w-0 flex-1 text-base text-foreground" numberOfLines={2}>
                  {task.title}
                </Text>
                {counts.length > 0 ? <ThreadRunCountNumbers counts={counts} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </PullRequestSheetContent>
  );
}
