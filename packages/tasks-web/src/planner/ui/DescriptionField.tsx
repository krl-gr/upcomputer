import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";

import { LazyMarkdownEditor } from "../../markdown/LazyMarkdownEditor.tsx";
import { usePlanner } from "./plannerContext.ts";

/**
 * A task description: always editable markdown that reads like the rendered
 * text (wande's Milkdown editor). Agents write descriptions in markdown too.
 */
export function DescriptionField(props: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly autoFocus?: boolean;
  readonly className?: string;
}) {
  const gt = useGT();
  const { environmentId } = usePlanner();
  return (
    <LazyMarkdownEditor
      value={props.value}
      onChange={props.onChange}
      environmentId={EnvironmentId.make(environmentId)}
      ariaLabel={gt`Description`}
      placeholder={gt`Description, / for blocks`}
      {...(props.autoFocus ? { autoFocus: true } : {})}
      className={props.className ?? "min-h-24 text-sm"}
    />
  );
}
