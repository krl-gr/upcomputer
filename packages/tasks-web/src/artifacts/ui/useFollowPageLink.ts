import { useGT } from "gt-react";

import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";

/**
 * A page has no way out of its own, so the person sees the whole address before it is used.
 * Anything but a web or mail address goes nowhere.
 */
export function useFollowPageLink(open: (href: string) => void) {
  const gt = useGT();
  return (href: string) => {
    if (!/^(https?:\/\/|mailto:)/i.test(href)) return;
    const toast = toastManager.add({
      type: "info",
      title: gt`This page links to another site`,
      description: href,
      data: { actionVariant: "outline" },
      actionProps: {
        children: gt({ context: "button that opens a web address" })`Open`,
        onClick: () => {
          toastManager.close(toast);
          open(href);
        },
      },
    });
  };
}
