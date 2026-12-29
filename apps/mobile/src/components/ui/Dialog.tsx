import { Alert as SwiftAlert, Button, Spacer, Text } from "@expo/ui/swift-ui";
import { getMessages, msg, useGT } from "gt-react-native";
import { Alert, type AlertButton } from "react-native";

import type { ConfirmDialogRequest, ConfirmProps, TextInputDialogRequest } from "./Dialog.types";
import { NativeThemeHost } from "./NativeThemeHost";

export type { ConfirmDialogRequest, TextInputDialogRequest } from "./Dialog.types";

export function alert(...args: Parameters<typeof Alert.alert>): void {
  Alert.alert(...args);
}

export async function choose(title: string, choices: readonly AlertButton[]): Promise<void> {
  const m = await getMessages();
  Alert.alert(title, undefined, [...choices, { text: m(msg("Cancel")), style: "cancel" }]);
}

export async function confirm(request: ConfirmDialogRequest): Promise<void> {
  const m = await getMessages();
  Alert.alert(request.title, request.message, [
    { text: request.cancelText ?? m(msg("Cancel")), style: "cancel", onPress: request.onCancel },
    {
      text: request.confirmText,
      style: request.destructive ? "destructive" : "default",
      onPress: request.onConfirm,
    },
  ]);
}

export async function prompt(request: TextInputDialogRequest): Promise<void> {
  const m = await getMessages();
  Alert.prompt(
    request.title,
    request.message,
    [
      { text: request.cancelText ?? m(msg("Cancel")), style: "cancel", onPress: request.onCancel },
      { text: request.confirmText, onPress: (value) => request.onConfirm(value ?? "") },
    ],
    "plain-text",
    request.initialValue,
  );
}

/** The system alert, from SwiftUI: React Native's `Alert` cannot be closed by the app. */
export function Confirm(props: ConfirmProps) {
  const gt = useGT();
  return (
    <NativeThemeHost pointerEvents="none" style={{ position: "absolute", width: 1, height: 1 }}>
      <SwiftAlert
        title={props.title}
        isPresented={props.open}
        onIsPresentedChange={(presented) => {
          if (!presented) props.onClose();
        }}
      >
        {/* Nothing to tap: the screen opens it, but the alert hangs on a view that is there. */}
        <SwiftAlert.Trigger>
          <Spacer />
        </SwiftAlert.Trigger>
        <SwiftAlert.Actions>
          <Button role="cancel" label={props.cancelText ?? gt`Cancel`} />
          <Button
            role={props.destructive ? "destructive" : "default"}
            label={props.confirmText}
            onPress={props.onConfirm}
          />
        </SwiftAlert.Actions>
        {props.message ? (
          <SwiftAlert.Message>
            <Text>{props.message}</Text>
          </SwiftAlert.Message>
        ) : null}
      </SwiftAlert>
    </NativeThemeHost>
  );
}

export function Host() {
  return null;
}
