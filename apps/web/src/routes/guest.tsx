import { createFileRoute } from "@tanstack/react-router";
import { ARTIFACT_GUEST_PARAM } from "@t3tools/tasks-contracts/artifactGuestPage";
import { lazy, Suspense } from "react";

import { GuestPage } from "../components/guest/GuestPage";

const ArtifactGuestPage = lazy(() =>
  import("@t3tools/tasks-web/artifactGuest").then((module) => ({
    default: module.ArtifactGuestPage,
  })),
);

export const Route = createFileRoute("/guest")({
  // Up.computer: a guest link may open an artifact instead of a thread.
  component: () =>
    new URLSearchParams(window.location.search).has(ARTIFACT_GUEST_PARAM) ? (
      <Suspense fallback={null}>
        <ArtifactGuestPage />
      </Suspense>
    ) : (
      <GuestPage />
    ),
});
