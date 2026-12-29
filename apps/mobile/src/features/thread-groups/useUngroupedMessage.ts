import { part, plural, useGT } from "gt-react-native";

/** The undo notice's words after threads leave their groups. */
export function useUngroupedMessage(count: number) {
  const gt = useGT();
  return count > 1
    ? gt`${plural(
        { count },
        {
          one: part`Removed ${{ count }} thread from group`,
          other: part`Removed ${{ count }} threads from group`,
        },
      )}`
    : gt`Removed thread from group`;
}
