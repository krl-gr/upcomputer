/** Up.computer: only Android phones draw a header band over a rounded card, so iOS is never flat. */
// oxlint-disable-next-line t3code/no-hookless-use-function -- Non-Android stub of a hook; the .android.ts file calls hooks.
export function useFlatWorkspaceChrome() {
  return false;
}
