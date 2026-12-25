import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";
import { FormSheet } from "react-native-screens";
import { useResolveClassNames } from "uniwind";
import { AppBar } from "./AppBar";
import { BottomSheetContext } from "./BottomSheetContext";
import { RoutedFormSheetContext } from "./RoutedFormSheetContext";
import { ScreenContent } from "./ScreenContent";
import { SheetEdge } from "./SheetEdge.android";
import { SheetOpenContext } from "./SheetOpenContext";
import { SheetOverPage } from "../../features/layout/workspace/sheetOverPage";
import type { SheetProps } from "./Sheet.types";
export type { SheetProps } from "./Sheet.types";

export function Sheet(props: SheetProps) {
  const containerStyle = useResolveClassNames("bg-sheet-solid");
  const gt = useGT();
  const [kept, setKept] = useState(true);
  const isOpen = kept && props.open !== false;
  const { confirm, pages = [] } = props;
  const page = pages.at(-1);
  const close = props.dismissDisabled
    ? undefined
    : (props.onCloseRequest ?? (() => setKept(false)));
  return (
    <FormSheet
      isOpen={isOpen}
      detents={props.fullHeight ? [0.9] : [0.5, 0.9]}
      prefersGrabberVisible={false}
      // Back and a swipe leave the pushed page first.
      preventNativeDismiss={
        props.dismissDisabled || page !== undefined || props.onCloseRequest !== undefined
      }
      onNativeDismissPrevented={
        page ? page.onBack : props.dismissDisabled ? undefined : props.onCloseRequest
      }
      nativeContainerStyle={containerStyle}
      onDidAppear={props.onShown}
      onDismiss={props.onClose}
      onNativeDismiss={props.onClose}
    >
      <BottomSheetContext value>
        <RoutedFormSheetContext value={false}>
          {/* Android FormSheet does not bound flex children. */}
          <View collapsable={false} className="absolute inset-0 bg-sheet-solid">
            {page ? (
              <AppBar
                sheet
                title={page.title}
                onBack={page.onBack}
                hideBottomBorder
                {...(page.confirm ? { confirm: page.confirm } : {})}
              />
            ) : (
              <AppBar
                sheet
                title={props.title}
                hideBottomBorder
                menus={props.menu ? [props.menu] : undefined}
                {...(confirm
                  ? { confirm, onClose: close, closeAccessibilityLabel: gt`Cancel` }
                  : props.closeIcon
                    ? { onClose: close }
                    : { onBack: close })}
              />
            )}
            {/* Up.computer: drawn over the window, not under the page's floating bars. */}
            <SheetOverPage>
              <ScreenContent avoidsKeyboard={confirm !== undefined || page?.confirm !== undefined}>
                <SheetOpenContext value={isOpen}>
                  {/* Stays mounted under a page, so the form keeps its scroll position. */}
                  <View collapsable={false} className={page ? "hidden" : "flex-1"}>
                    {props.children}
                  </View>
                  {pages.map((entry) => (
                    <View
                      key={entry.key}
                      collapsable={false}
                      className={entry === page ? "flex-1" : "hidden"}
                    >
                      {entry.children}
                    </View>
                  ))}
                </SheetOpenContext>
              </ScreenContent>
            </SheetOverPage>
            <SheetEdge />
            <View
              pointerEvents="none"
              className="absolute top-1 h-1 w-8 self-center rounded-full bg-header-foreground/40"
            />
          </View>
        </RoutedFormSheetContext>
      </BottomSheetContext>
    </FormSheet>
  );
}
