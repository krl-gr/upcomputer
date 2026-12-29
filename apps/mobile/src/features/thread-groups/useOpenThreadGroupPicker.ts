import { useNavigation } from "@react-navigation/native";

import { useStableCallback } from "../../lib/useStableCallback";
import { threadGroupTargets, type ThreadGroupTarget } from "./threadGroupEditMode";

export function useOpenThreadGroupPicker() {
  const navigation = useNavigation();
  return useStableCallback((threads: ReadonlyArray<ThreadGroupTarget>) =>
    navigation.navigate("ThreadGroupPicker", { threads: threadGroupTargets(threads) }),
  );
}
