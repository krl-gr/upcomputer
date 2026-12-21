import { T } from "gt-react";

import { DialogDescription, DialogTitle } from "../components/ui/dialog";

/** The action editor's title and description when it edits the worktree setup action alone. */
export function SetupActionEditorHeader({ isEditing }: { readonly isEditing: boolean }) {
  return (
    <>
      <DialogTitle>{isEditing ? <T>Edit Setup Action</T> : <T>Add Setup Action</T>}</DialogTitle>
      <DialogDescription>
        <T>A setup action runs in each new worktree when it is created.</T>
      </DialogDescription>
    </>
  );
}
