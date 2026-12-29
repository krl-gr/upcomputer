import { Alert, Button, Spacer, Text } from "@expo/ui/swift-ui";
import { useGT } from "gt-react-native";

import type { ConfirmProps } from "./Dialog.types";
import { NativeThemeHost } from "./NativeThemeHost";

/** The system alert, from SwiftUI: React Native's `Alert` cannot be closed by the app. */
export function ConfirmDialog(props: ConfirmProps) {
  const gt = useGT();
  return (
    <NativeThemeHost pointerEvents="none" style={{ position: "absolute", width: 1, height: 1 }}>
      <Alert
        title={props.title}
        isPresented={props.open}
        onIsPresentedChange={(presented) => {
          if (!presented) props.onClose();
        }}
      >
        {/* Nothing to tap: the screen opens it, but the alert hangs on a view that is there. */}
        <Alert.Trigger>
          <Spacer />
        </Alert.Trigger>
        <Alert.Actions>
          <Button role="cancel" label={props.cancelText ?? gt`Cancel`} />
          <Button
            role={props.destructive ? "destructive" : "default"}
            label={props.confirmText}
            onPress={props.onConfirm}
          />
        </Alert.Actions>
        {props.message ? (
          <Alert.Message>
            <Text>{props.message}</Text>
          </Alert.Message>
        ) : null}
      </Alert>
    </NativeThemeHost>
  );
}
