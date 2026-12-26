import type {
  ArtifactFilters,
  ArtifactListView,
  ScopedArtifact,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import {
  artifactTags,
  DEFAULT_ARTIFACT_FILTERS,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import type { useGT } from "gt-react-native";

import type { AppBarMenu } from "../../components/ui/AppBar.types";
import type { AppSymbolName } from "../../components/ui/AppSymbol.android";

export interface ArtifactProject {
  readonly environmentId: string;
  readonly id: string;
  readonly title: string;
}

export const artifactProjectKey = (project: {
  readonly environmentId: string;
  readonly id: string;
}) => `${project.environmentId}:${project.id}`;

/** Android leaves out a menu icon it has no glyph for, so only the names it knows. */
const menuIcon = (name: Extract<AppSymbolName, string>) => name;

/**
 * The list's one menu, the header's •••: how the artifacts look, which ones show, and the way
 * back to all of them. Projects and tags without an artifact are no choice.
 */
export function artifactListMenu(
  input: {
    readonly artifacts: ReadonlyArray<ScopedArtifact>;
    readonly projects: ReadonlyArray<ArtifactProject>;
    /** Names a project's computer, where projects of several computers are listed. */
    readonly computerOf: (environmentId: string) => string | undefined;
    readonly view: ArtifactListView;
    readonly filters: ArtifactFilters;
    readonly projectKey: string | null;
    readonly onView: (view: ArtifactListView) => void;
    readonly onFilters: (filters: ArtifactFilters) => void;
    readonly onProject: (key: string | null) => void;
  },
  gt: ReturnType<typeof useGT>,
): AppBarMenu {
  const { artifacts, view, filters, projectKey, onView, onFilters, onProject } = input;
  const used = new Set(
    artifacts.map(({ environmentId, projectId }) =>
      artifactProjectKey({ environmentId, id: projectId }),
    ),
  );
  const projects = input.projects.filter((project) => used.has(artifactProjectKey(project)));
  const tags = [...new Set([...artifactTags(artifacts), ...filters.tags])];
  const applied = [
    projectKey !== null,
    filters.tags.length > 0,
    filters.thisChat,
    filters.archived,
  ].filter(Boolean).length;
  return {
    title: applied > 0 ? gt`View and filters, ${{ count: applied }} applied` : gt`View and filters`,
    icon: "up.more-horizontal",
    items: [
      {
        id: "view",
        inline: true,
        items: [
          {
            id: "view:grid",
            title: gt`Thumbnails`,
            icon: menuIcon("square.grid.2x2"),
            selected: view === "grid",
            onPress: () => onView("grid"),
          },
          {
            id: "view:list",
            title: gt({ context: "way to show artifacts: as rows" })`List`,
            icon: menuIcon("list.bullet"),
            selected: view === "list",
            onPress: () => onView("list"),
          },
        ],
      },
      {
        id: "filters",
        inline: true,
        items: [
          {
            id: "project",
            title: gt`Project`,
            icon: menuIcon("folder"),
            items: [
              {
                id: "project:all",
                title: gt`All projects`,
                selected: projectKey === null,
                onPress: () => onProject(null),
              },
              ...projects.map((project) => {
                const key = artifactProjectKey(project);
                return {
                  id: `project:${key}`,
                  title: project.title,
                  subtitle: input.computerOf(project.environmentId),
                  selected: projectKey === key,
                  onPress: () => onProject(key),
                };
              }),
            ],
          },
          ...(tags.length > 0
            ? [
                {
                  id: "tags",
                  title: gt`Tags`,
                  icon: menuIcon("tag"),
                  items: [
                    {
                      id: "tag:all",
                      title: gt`All tags`,
                      selected: filters.tags.length === 0,
                      onPress: () => onFilters({ ...filters, tags: [] }),
                    },
                    ...tags.map((tag) => ({
                      id: `tag:${tag}`,
                      title: tag,
                      selected: filters.tags.includes(tag),
                      onPress: () =>
                        onFilters({
                          ...filters,
                          tags: filters.tags.includes(tag)
                            ? filters.tags.filter((other) => other !== tag)
                            : [...filters.tags, tag],
                        }),
                    })),
                  ],
                },
              ]
            : []),
          {
            id: "this-chat",
            title: gt`This chat`,
            icon: menuIcon("bubble.left"),
            selected: filters.thisChat,
            onPress: () => onFilters({ ...filters, thisChat: !filters.thisChat }),
          },
          {
            id: "archived",
            title: gt`Show archived`,
            icon: menuIcon("archivebox"),
            selected: filters.archived,
            onPress: () => onFilters({ ...filters, archived: !filters.archived }),
          },
        ],
      },
      ...(applied > 0
        ? [
            {
              id: "reset",
              title: gt`Reset`,
              icon: menuIcon("arrow.uturn.backward"),
              onPress: () => {
                onFilters(DEFAULT_ARTIFACT_FILTERS);
                onProject(null);
              },
            },
          ]
        : []),
    ],
  };
}
