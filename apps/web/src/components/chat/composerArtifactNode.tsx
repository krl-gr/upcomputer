import { ArtifactMarkdownLink } from "@t3tools/tasks-web/artifactLink";
import type { ArtifactLink } from "@t3tools/tasks-contracts/v1";
import { Node } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { ShapesIcon } from "lucide-react";
import { use } from "react";

import { ComposerContextActionsContext } from "../composerContextActions";
import { ContextChip, ContextChipLabel } from "../ContextChip";

/** An artifact's name where its chip cannot be a link. */
export function InertArtifactChip(props: { readonly title: string }) {
  return (
    <ContextChip kind="thread">
      <ShapesIcon aria-hidden />
      <ContextChipLabel>{props.title}</ContextChipLabel>
    </ContextChip>
  );
}

/** An artifact link in the prompt, as the same chip a sent message shows. */
export const composerArtifactExtension = (chipClassName: string) =>
  Node.create<{ readonly chipClassName: string }>({
    name: "composer-artifact",
    group: "inline",
    inline: true,
    atom: true,
    selectable: true,
    addOptions: () => ({ chipClassName }),
    addAttributes() {
      return { link: { default: null }, title: { default: "" }, source: { default: "" } };
    },
    renderHTML({ node }) {
      return ["span", {}, node.attrs.source];
    },
    addNodeView() {
      return ReactNodeViewRenderer(ComposerArtifactNodeView);
    },
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            handleDOMEvents: {
              // ProseMirror would select the pressed chip, and the next keystroke would replace it.
              mousedown: (_view, event) =>
                event.target instanceof Element &&
                event.target.closest("a[data-artifact-chip]") !== null,
            },
          },
        }),
      ];
    },
  });

function ComposerArtifactNodeView({ node, extension }: NodeViewProps) {
  const { environmentId } = use(ComposerContextActionsContext);
  const title = String(node.attrs.title);
  return (
    <NodeViewWrapper as="span" className={extension.options.chipClassName}>
      {environmentId ? (
        <ArtifactMarkdownLink
          environmentId={environmentId}
          link={node.attrs.link as ArtifactLink}
          label={title}
        />
      ) : (
        <InertArtifactChip title={title} />
      )}
    </NodeViewWrapper>
  );
}
