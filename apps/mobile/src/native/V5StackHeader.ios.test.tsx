import type { NativeStackHeaderItem } from "@react-navigation/native-stack";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { StackHeaderConfigProps } from "react-native-screens";
import { expect, it, vi } from "vite-plus/test";

const bridge = vi.hoisted(() => ({ ios: undefined as StackHeaderConfigProps["ios"] }));

vi.mock("react-native", () => ({
  StyleSheet: { flatten: (style: unknown) => style },
  View: ({ children }: { children?: ReactNode }) => children,
  Image: () => null,
  Pressable: (props: {
    children?: ReactNode;
    accessibilityLabel?: string;
    onPress?: () => void;
  }) => (
    <button aria-label={props.accessibilityLabel} onClick={props.onPress}>
      {props.children}
    </button>
  ),
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardController: { dismiss: vi.fn() },
  useKeyboardState: () => false,
}));
vi.mock("../lib/useMobileNavigationTheme", () => ({
  useMobileNavigationTheme: () => ({ colors: { card: "white" } }),
}));
vi.mock("./native-layout-metrics", () => ({
  useDeviceType: () => "phone",
  useNativeLayoutMetrics: () => null,
}));
vi.mock("react-native-screens", () => ({
  Stack: {
    HeaderConfig: ({ ios }: StackHeaderConfigProps) => {
      bridge.ios = ios;
      return null;
    },
  },
}));
vi.mock("../components/ui/AppText", () => ({
  AppText: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../components/ui/useControlTheme", () => ({ useControlTheme: () => ({ colors: {} }) }));

import { V5StackHeader } from "./V5StackHeader.ios";

it.each(["leadingItems", "trailingItems", "toolbarItems"] as const)(
  "updates native enabled state after permissions change in %s",
  (placement) => {
    bridge.ios = undefined;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const root = createRoot(document.createElement("div"));
    const onPress = () => {};
    try {
      for (const disabled of [true, false, undefined, true]) {
        const items: NativeStackHeaderItem[] = [
          { type: "button", label: "Files", disabled, onPress },
          {
            type: "menu",
            label: "Terminal",
            disabled,
            menu: { items: [{ type: "action", label: "Open terminal", onPress }] },
          },
        ];
        act(() =>
          root.render(
            <V5StackHeader
              canGoBack={false}
              options={{
                unstable_headerLeftItems: () => (placement === "leadingItems" ? items : []),
                unstable_headerRightItems: () => (placement === "trailingItems" ? items : []),
                unstable_headerToolbarItems: () => (placement === "toolbarItems" ? items : []),
              }}
            />,
          ),
        );
        const nativeItems = (bridge.ios as StackHeaderConfigProps["ios"])?.[placement];
        expect(nativeItems).toHaveLength(2);
        for (const item of nativeItems ?? []) {
          if (item.type !== "item" || "render" in item)
            throw new Error("Expected a native bar item");
          // RNSHeaderContentFactory sets UIBarButtonItem.enabled to !item.disabled.
          expect(!item.disabled).toBe(!disabled);
        }
      }
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it("draws a button's count, which a native bar item can't, only while it has one", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onPress = vi.fn();
  const header = createRoot(document.createElement("div"));
  const container = document.createElement("div");
  const drawn = createRoot(container);
  const trailingItem = (badge?: { value: number }) => {
    const button: NativeStackHeaderItem = {
      type: "button",
      label: "Filters",
      icon: { type: "image", source: 1 },
      badge,
      onPress,
    };
    act(() =>
      header.render(
        <V5StackHeader canGoBack={false} options={{ unstable_headerRightItems: () => [button] }} />,
      ),
    );
    const [item] = (bridge.ios as StackHeaderConfigProps["ios"])?.trailingItems ?? [];
    if (item?.type !== "item") throw new Error("Expected a bar item");
    return item;
  };
  try {
    expect("render" in trailingItem()).toBe(false);
    const item = trailingItem({ value: 3 });
    if (!("render" in item) || !item.render) throw new Error("Expected a drawn item");
    const { render } = item;
    act(() => drawn.render(render()));
    const filters = container.querySelector<HTMLButtonElement>('button[aria-label="Filters"]');
    expect(filters?.textContent).toBe("3");
    act(() => filters?.click());
    expect(onPress).toHaveBeenCalledOnce();
  } finally {
    act(() => {
      drawn.unmount();
      header.unmount();
    });
    vi.unstubAllGlobals();
  }
});
