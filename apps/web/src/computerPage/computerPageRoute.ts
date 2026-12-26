import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useLocation, useNavigate } from "@tanstack/react-router";

export const COMPUTER_PAGE_PATH = "/computer";

/** The computer whose page is open, or null on any other page. */
export function useOpenComputerPageId(): EnvironmentId | null {
  return useLocation({
    select: (location) => {
      if (location.pathname !== COMPUTER_PAGE_PATH) return null;
      const id = (location.search as { readonly id?: unknown }).id;
      return typeof id === "string" && id !== "" ? EnvironmentId.make(id) : null;
    },
  });
}

export function useOpenComputerPage(): (environmentId: EnvironmentId) => void {
  const navigate = useNavigate();
  return (environmentId) =>
    void navigate({
      to: "/$",
      params: { _splat: COMPUTER_PAGE_PATH.slice(1) },
      search: { id: environmentId },
    } as never);
}
