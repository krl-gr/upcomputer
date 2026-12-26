import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import { test } from "vite-plus/test";

const source = NodeFS.readFileSync(new URL("./WorkspaceViewLayout.tsx", import.meta.url), "utf8");

test("workspace header actions are the shared outline button, not hand-rolled ones", () => {
  NodeAssert.match(
    source,
    /<Button\s+variant="outline"\s+size=\{action\.label \? "sm" : "icon-sm"\}/,
  );
  NodeAssert.doesNotMatch(source, /<button/);
});

const sourceFiles = (directory: URL): string[] =>
  NodeFS.readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(new URL(`${entry.name}/`, directory))
      : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
        ? [NodeFS.readFileSync(new URL(entry.name, directory), "utf8")]
        : [],
  );

test("pages use upstream's page header and leave the sidebar toggle to the shared chrome", () => {
  NodeAssert.match(
    source,
    /import \{ WorkspacePageHeader \} from "\.\.\/\.\.\/\.\.\/\.\.\/apps\/web\/src\/extensionApi\.ts";/,
  );
  NodeAssert.match(source, /<WorkspacePageHeader electron=\{isElectron\}[\s>]/);
  NodeAssert.doesNotMatch(source, /<header/);
  for (const file of sourceFiles(new URL("../", import.meta.url))) {
    NodeAssert.doesNotMatch(file, /SidebarTrigger/);
  }
});

test("page content sits inside the header's gutters", () => {
  NodeAssert.match(source, /pl-\(--workspace-gutter-start\) pr-\(--workspace-gutter-end\)/);
  for (const view of ["TasksView.tsx", "AgentsView.tsx"]) {
    const viewSource = NodeFS.readFileSync(new URL(`./${view}`, import.meta.url), "utf8");
    // Content adds no horizontal padding or centering of its own.
    NodeAssert.doesNotMatch(viewSource, /max-w-\[1600px\]/);
  }
});

test("the Tasks header has one Filters button, wide or narrow", () => {
  const tasksView = NodeFS.readFileSync(new URL("./TasksView.tsx", import.meta.url), "utf8");
  const toolbar = tasksView.slice(
    tasksView.indexOf("toolbar={"),
    tasksView.indexOf("onNavigateBack={"),
  );
  NodeAssert.equal(toolbar.match(/<TaskFiltersButton/g)?.length, 1);
});

test("Tasks has a project filter apart from the sidebar's scope, and Agents has none", () => {
  const tasksRoute = NodeFS.readFileSync(new URL("./TasksRoute.tsx", import.meta.url), "utf8");
  NodeAssert.match(tasksRoute, /usePagesProjectFilter\(\)/);
  for (const file of ["AgentsRoute.tsx", "AgentsView.tsx"]) {
    const agentsSource = NodeFS.readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    NodeAssert.doesNotMatch(
      agentsSource,
      /usePagesProjectFilter|ProjectFilterSelect|projectSelect/,
    );
  }
  // The pages neither read nor change the sidebar's project filter.
  for (const file of sourceFiles(new URL("../", import.meta.url))) {
    NodeAssert.doesNotMatch(file, /sidebarProjectScopeKey|setSidebarProjectScopeKey/);
  }
});

test("no muted context label follows the page title", () => {
  NodeAssert.doesNotMatch(source, /titleDetail|context/);
  NodeAssert.doesNotMatch(source, /" · "/);
  for (const view of ["TasksView.tsx", "AgentsView.tsx"]) {
    const viewSource = NodeFS.readFileSync(new URL(`./${view}`, import.meta.url), "utf8");
    NodeAssert.doesNotMatch(viewSource, /titleDetail=/);
  }
});
