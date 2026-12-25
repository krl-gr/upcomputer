import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, expect, it } from "vite-plus/test";

import {
  selectThreadRightPanelState,
  useRightPanelStore,
  withoutSubagentsSurface,
} from "../rightPanelStore";

const ref = scopeThreadRef(EnvironmentId.make("env"), ThreadId.make("thread"));
const stored = () => selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);

beforeEach(() => {
  useRightPanelStore.setState(useRightPanelStore.getInitialState());
});

it("shows a panel without its stored Subagents tab, which stays stored", () => {
  const store = useRightPanelStore.getState();
  store.open(ref, "diff");
  store.open(ref, "subagents");
  const shown = withoutSubagentsSurface(stored());
  expect(shown.surfaces.map((surface) => surface.id)).toEqual(["diff"]);
  expect(shown).toMatchObject({ isOpen: true, activeSurfaceId: "diff" });
  expect(stored().activeSurfaceId).toBe("subagents");
});

it("closes a panel that held only Subagents, and opening it shows the launcher", () => {
  const store = useRightPanelStore.getState();
  store.open(ref, "subagents");
  expect(withoutSubagentsSurface(stored()).isOpen).toBe(false);

  store.toggleVisibility(ref, false, true);
  expect(withoutSubagentsSurface(stored())).toMatchObject({
    isOpen: true,
    activeSurfaceId: null,
    surfaces: [],
  });
});

it("toggles the panel as before while subagents are shown", () => {
  const store = useRightPanelStore.getState();
  store.open(ref, "subagents");
  store.toggleVisibility(ref, false, false);
  expect(stored()).toMatchObject({ isOpen: false, activeSurfaceId: "subagents" });
});
