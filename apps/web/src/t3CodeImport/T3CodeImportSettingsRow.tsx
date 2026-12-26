import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { T, useGT, Var } from "gt-react";
import { useState } from "react";

import { RelativeTime } from "../components/RelativeTime";
import { SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Button } from "../components/ui/button";
import { isUpToDate } from "./t3CodeImport.logic";
import { T3CodeImportDialog } from "./T3CodeImportDialog";
import { useT3CodeImport } from "./useT3CodeImport";
import { useT3CodeImportText } from "./useT3CodeImportText";

/** Settings, Projects: always there, so the import can be found again after "Not now". */
export function T3CodeImportSettingsRow({
  environmentId,
}: {
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const text = useT3CodeImportText();
  const searchableSetting = useSearchableSetting();
  const t3CodeImport = useT3CodeImport(environmentId, true);
  const [open, setOpen] = useState(false);
  if (t3CodeImport === null) return null;
  const { scan, job } = t3CodeImport;

  const importedAt = scan?.kind === "found" ? scan.data.importedAt : null;
  const description =
    job?.kind === "running" ? (
      <span className="tabular-nums">{text.progress(job)}</span>
    ) : scan === null ? (
      text.reading
    ) : scan.kind === "notFound" ? (
      gt`Not found in ${{ folder: scan.folder }}.`
    ) : scan.kind === "diskFull" ? (
      gt`Not enough space to import`
    ) : scan.kind === "blocked" ? (
      scan.reason === "newer" ? (
        gt`This T3 Code is newer than Up.computer can read. Update Up.computer first.`
      ) : (
        gt`Found, but its data could not be read.`
      )
    ) : importedAt === null ? (
      text.found(scan.data)
    ) : (
      <T>
        Last imported <Var>{<RelativeTime timestamp={importedAt} />}</Var>.{" "}
        <Var>{isUpToDate(scan.data) ? gt`Nothing new since then.` : text.since(scan.data)}</Var>
      </T>
    );

  return (
    <>
      <SettingsRow
        {...searchableSetting("t3-code-import")}
        description={description}
        data-t3-code-import-row={job?.kind ?? scan?.kind ?? "reading"}
        control={
          <Button
            size="sm"
            variant="outline"
            onClick={() => setOpen(true)}
            data-t3-code-import="open"
          >
            {job?.kind === "running"
              ? gt({ context: "verb, opens the import progress" })`Show`
              : scan?.kind === "notFound"
                ? gt`Choose folder`
                : gt({ context: "verb" })`Review`}
          </Button>
        }
      />
      {open ? (
        <T3CodeImportDialog
          environmentId={environmentId}
          t3CodeImport={t3CodeImport}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
