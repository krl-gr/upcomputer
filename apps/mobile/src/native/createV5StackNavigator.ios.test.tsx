import type { ParamListBase, StackNavigationState } from "@react-navigation/native";
import { act, createContext, type ComponentProps, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Stack as NativeStack } from "react-native-screens";
import { expect, it, vi } from "vite-plus/test";

type ScreenProps = ComponentProps<typeof NativeStack.Screen>;
const screens = vi.hoisted(() => new Map<string, ScreenProps>());

vi.mock("react-native", () => ({
  StyleSheet: { flatten: (style: unknown) => style },
  View: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("react-native-screens", () => ({
  Stack: {
    Host: ({ children }: { children?: ReactNode }) => children,
    Screen: (props: ScreenProps) => {
      screens.set(props.screenKey, props);
      return null;
    },
  },
}));
vi.mock("@react-navigation/native", () => ({
  NavigationContext: createContext(undefined),
  NavigationRouteContext: createContext(undefined),
  usePreventRemoveContext: () => ({ preventedRoutes: {} }),
}));
vi.mock("@react-navigation/native-stack", () => ({ NativeStackView: () => null }));
vi.mock("./V5StackHeader.ios", () => ({ V5StackHeader: () => null }));
vi.mock("./NativeColumnContent.ios", () => ({ NativeColumnContent: () => null }));
vi.mock("./NativeScrollViewMarker", () => ({
  NativeScrollEdgeEffectsContext: createContext(undefined),
}));

import { V5CardStackView, type V5StackViewProps } from "./createV5StackNavigator.ios";
import { NativeWorkspaceTabActivityContext } from "./v5-workspace-context";
import { createDeferredNavigation } from "../features/layout/deferred-navigation";

const home = { key: "home", name: "Home" };
const thread = { key: "thread", name: "Thread" };
const other = { key: "other", name: "Thread" };

function fire(
  key: string,
  event:
    | "onWillAppear"
    | "onDidAppear"
    | "onWillDisappear"
    | "onDidDisappear"
    | "onDismiss"
    | "onNativeDismiss",
) {
  // Dismissal handlers take the screen key; the appearance handlers ignore it.
  const handler = screens.get(key)?.[event] as ((screenKey: string) => void) | undefined;
  if (!handler) throw new Error(`No ${event} for ${key}`);
  act(() => handler(key));
}

function renderThreadStack(tabActive?: boolean, followNativePop?: (key: string | null) => void) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  screens.clear();
  let state: StackNavigationState<ParamListBase> = {
    key: "stack",
    type: "stack",
    stale: false,
    index: 1,
    routeNames: ["Home", "Thread"],
    routes: [home, thread],
    preloadedRoutes: [],
  };
  const navigation = { getState: () => state, emit: vi.fn(), dispatch: vi.fn() };
  const descriptor = (route: typeof home) => ({
    route,
    navigation,
    options: {},
    render: () => null,
  });
  const onRootVisibilityChange = vi.fn();
  const onNativePopChange = vi.fn(followNativePop);
  const root = createRoot(document.createElement("div"));
  const render = () => {
    const stack = (
      <V5CardStackView
        {...({
          state,
          navigation,
          descriptors: Object.fromEntries(
            state.routes.map((route) => [route.key, descriptor(route)]),
          ),
          describe: () => descriptor(home),
        } as unknown as V5StackViewProps)}
        onRootVisibilityChange={onRootVisibilityChange}
        onNativePopChange={onNativePopChange}
      />
    );
    act(() =>
      root.render(
        tabActive === undefined ? (
          stack
        ) : (
          <NativeWorkspaceTabActivityContext
            value={{ active: tabActive, isActive: () => tabActive }}
          >
            {stack}
          </NativeWorkspaceTabActivityContext>
        ),
      ),
    );
  };
  render();
  return {
    navigation,
    onRootVisibilityChange,
    onNativePopChange,
    /** Renders the stack after the router moves to `routes`. */
    showRoutes(routes: (typeof home)[]) {
      state = { ...state, index: routes.length - 1, routes };
      render();
    },
    unmount: () => act(() => root.unmount()),
    [Symbol.dispose]() {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    },
  };
}

it("hides the root when a detail card appears, including after a cancelled back swipe", () => {
  using stack = renderThreadStack(true);

  // Cold-start deep link: Home's initial willAppear arrives before the thread's.
  fire("home", "onWillAppear");
  fire("thread", "onWillAppear");
  expect(stack.onRootVisibilityChange).toHaveBeenLastCalledWith(false);

  fire("home", "onWillAppear");
  fire("thread", "onDidAppear");
  expect(stack.onRootVisibilityChange).toHaveBeenLastCalledWith(false);
});

// regression: #59101 a thread tapped while native Back popped a card opened alone, with no Back
it("opens a thread selected during native Back only after UIKit removes the popped card", async () => {
  const selection = createDeferredNavigation();
  using stack = renderThreadStack(undefined, (key) => selection.hold(key !== null));
  const log: string[] = [];
  stack.navigation.dispatch.mockImplementation((action: { type: string; source?: string }) =>
    log.push(`${action.type} ${action.source}`),
  );

  fire("thread", "onWillDisappear");
  fire("home", "onWillAppear");
  selection.run(() => log.push("select other"));
  // UIKit already removed the card, so committing the selection now would drop Home instead.
  expect(log).toEqual([]);

  fire("thread", "onNativeDismiss");
  expect(log).toEqual(["POP thread"]);
  await Promise.resolve();
  expect(log).toEqual(["POP thread", "select other"]);

  screens.clear();
  stack.showRoutes([home, other]);
  expect([...screens.keys()]).toEqual(["home", "other"]);
  expect(screens.get("other")?.activityMode).toBe("attached");
});

// A held selection waits for the pop's end, also when no native dismissal reports it.
it.each<[string, (stack: ReturnType<typeof renderThreadStack>) => void]>([
  [
    "the router drops the card before UIKit removes it",
    (stack) => {
      stack.showRoutes([home]);
      fire("thread", "onDismiss");
    },
  ],
  ["the stack unmounts", (stack) => stack.unmount()],
])("reports the end of a native Back pop when %s", (_, end) => {
  using stack = renderThreadStack();
  fire("thread", "onWillDisappear");
  fire("home", "onWillAppear");
  expect(stack.onNativePopChange).toHaveBeenLastCalledWith("thread");

  end(stack);
  expect(stack.onNativePopChange).toHaveBeenLastCalledWith(null);
});

// Up.computer: More lies under Home, which the router keeps after its card is gone.
it("takes a root card off the card under it once, and moves the workspace there", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  screens.clear();
  const more = { key: "home:more", name: "Home" };
  const state = { key: "stack", index: 0, routes: [home] };
  const navigation = { getState: () => state, emit: vi.fn(), dispatch: vi.fn() };
  const descriptor = { navigation, options: {}, render: () => null };
  const onRootVisibilityChange = vi.fn();
  const root = createRoot(document.createElement("div"));
  let routes = [more, home];
  const render = () => {
    screens.clear();
    act(() =>
      root.render(
        <V5CardStackView
          {...({
            state: { ...state, routes, index: routes.length - 1 },
            navigation,
            descriptors: Object.fromEntries(
              routes.map((route) => [route.key, { ...descriptor, route }]),
            ),
            describe: () => descriptor,
          } as unknown as V5StackViewProps)}
          rootKey="home"
          onRootVisibilityChange={onRootVisibilityChange}
          onRootDismiss={() => {
            routes = [more];
          }}
        />,
      ),
    );
  };
  render();
  fire("home", "onWillAppear");
  fire("home", "onDidAppear");
  expect(onRootVisibilityChange).toHaveBeenLastCalledWith(true);

  fire("home", "onNativeDismiss");
  expect(navigation.dispatch).not.toHaveBeenCalled();
  render();
  expect([...screens.keys()]).toEqual(["home:more"]);

  // The next section reuses Home's key and is a new attached card.
  routes = [more, home];
  render();
  expect(screens.get("home")?.activityMode).toBe("attached");

  // A tap on the More tab: the card stays for UIKit's pop, then goes although Home is still a route.
  routes = [more];
  render();
  expect(screens.get("home")?.activityMode).toBe("detached");
  fire("home", "onDismiss");
  render();
  expect([...screens.keys()]).toEqual(["home:more"]);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
