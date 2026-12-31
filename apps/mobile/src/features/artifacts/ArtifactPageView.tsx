import type { ArtifactPage } from "@t3tools/tasks-client/artifacts/artifactStore";
import {
  answerArtifactSend,
  type ArtifactPageMessage,
} from "@t3tools/tasks-client/artifacts/pageMessages";
import { artifactPageParts, artifactShell } from "@t3tools/tasks-contracts/artifactDocument";
import { useGT } from "gt-react-native";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";

import { useAppForeground } from "../../lib/appState";
import { uuidv4 } from "../../lib/uuid";
import { webViewDecelerationRate } from "../../lib/webViewDecelerationRate";
import { WebPageEdge } from "../../native/WebPageEdge";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import { useHtmlRenderTheme } from "../threads/HtmlRenderWebView";
import { ArtifactNotice } from "./ArtifactNotice";
import {
  artifactHostScript,
  artifactPageBatches,
  loadPageScript,
  readHostMessage,
  sendToPageScript,
} from "./artifactPageHost";
import { artifactTapGate } from "./artifactTapGate";
import { FIRST_PAGE_RUN, nextPageRun, watchPage } from "./viewerState";

/** How much of the page the app covers, in points. */
export interface ArtifactPageInsets {
  readonly top: number;
  /** From side to side, as the composer does. */
  readonly bottom: number;
  /** The bottom right corner, where the menu button floats. */
  readonly corner: number;
}

interface ArtifactPageViewProps {
  readonly title: string;
  readonly page: ArtifactPage;
  readonly insets: ArtifactPageInsets;
  readonly annotating: boolean;
  readonly onMessage: (message: Exclude<ArtifactPageMessage, { type: "ready" | "send" }>) => void;
  /** The person sent a message from the page; rejects when it did not reach a chat. */
  readonly onSend: (text: string) => Promise<void>;
  /** The page stopped twice soon after it loaded: showing it again would only stop it again. */
  readonly onFailed: () => void;
}

/** One version of an HTML artifact, in a web view that reaches nothing but `upArtifact`. */
export function ArtifactPageView(props: ArtifactPageViewProps) {
  const [run, setRun] = useState(FIRST_PAGE_RUN);
  // Android stops every page at once when it needs their memory. Only the one on screen loads
  // again right away: all of them together would take that memory straight back.
  const panelShown = use(BotChatPanelContext)?.shown ?? true;
  const onScreen = useAppForeground() && panelShown;
  const [started, setStarted] = useState(run.id);
  if (onScreen && started !== run.id) setStarted(run.id);
  if (started !== run.id) return null;
  return (
    <PageWebView
      // A running page keeps its own state, so only another version or a stop loads it again.
      key={run.id}
      {...props}
      onStopped={(upFor) => {
        const next = nextPageRun(run, upFor);
        if (next === null) props.onFailed();
        else setRun(next);
      }}
      onRetry={() => setRun({ id: run.id + 1, retry: false })}
    />
  );
}

function PageWebView(
  props: ArtifactPageViewProps & {
    /** How long the page was up, in milliseconds; 0 when it never got ready. */
    readonly onStopped: (upFor: number) => void;
    readonly onRetry: () => void;
  },
) {
  const gt = useGT();
  const { page, insets, annotating } = props;
  const { layout } = useAdaptiveWorkspaceLayout();
  const view = useRef<WebView<object>>(null);
  const appTheme = useHtmlRenderTheme();
  const theme = {
    appearance: appTheme.appearance,
    variables: {
      ...appTheme.variables,
      "--inset-top": `${Math.round(insets.top)}px`,
      "--inset-bottom": `${Math.round(insets.bottom)}px`,
      "--inset-corner": `${Math.round(insets.corner)}px`,
    },
  };
  const [secret] = useState(uuidv4);
  // Built once: a new theme or inset reaches the running page as a message.
  const [html] = useState(() => artifactShell(theme, artifactHostScript(secret)));
  const batches = useRef<ReturnType<typeof artifactPageBatches> | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [watch] = useState(() => watchPage(setQuiet));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer: a web view that loads nothing reports nothing
  useEffect(() => {
    watch.heard(false);
    return watch.stop;
  }, [watch]);
  const [taps] = useState(artifactTapGate);
  const readyAt = useRef<number | null>(null);
  const onStopped = () =>
    props.onStopped(readyAt.current === null ? 0 : Date.now() - readyAt.current);
  const send = useEffectEvent((message: Record<string, unknown>) =>
    view.current?.injectJavaScript(sendToPageScript(message)),
  );
  const sendBatch = (batch: number) => {
    if (batch === 0) {
      const { version, content, data, state } = page.version;
      const { assets } = page;
      const parts = artifactPageParts({ version, content, data, state, assets, theme });
      batches.current = artifactPageBatches(parts, assets);
    }
    const next = batches.current?.next();
    view.current?.injectJavaScript(loadPageScript(next?.value ?? null));
  };
  const onMessage = (raw: string) => {
    const message = readHostMessage(raw, secret);
    if (message === null) return;
    watch.heard(message.type === "ready");
    if (message.type === "batch") return sendBatch(message.batch);
    if (message.type === "send") {
      void answerArtifactSend(taps.pass(message), props.onSend).then((answer) =>
        view.current?.injectJavaScript(sendToPageScript(answer)),
      );
      return;
    }
    if (message.type !== "ready") return props.onMessage(message);
    if (readyAt.current === null) readyAt.current = Date.now();
    // The page starts with what it was built with, which may be old by now.
    view.current?.injectJavaScript(sendToPageScript({ upArtifact: "theme", theme }));
    view.current?.injectJavaScript(sendToPageScript({ upArtifact: "annotate", on: annotating }));
  };
  const themeJson = JSON.stringify(theme);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page takes the theme as a message
  useEffect(() => send({ upArtifact: "theme", theme: JSON.parse(themeJson) }), [themeJson]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page draws its own outlines
  useEffect(() => send({ upArtifact: "annotate", on: annotating }), [annotating]);
  return (
    <WebPageEdge
      {...taps.handlers}
      style={{ flex: 1, backgroundColor: appTheme.variables["--background"] }}
      // Beside a list the effect is a flat strip in the app's colors.
      hidesTopEffect={layout.usesSplitView}
    >
      <WebView<object>
        ref={view}
        source={{ html }}
        accessibilityLabel={props.title}
        style={{ flex: 1, backgroundColor: "transparent" }}
        onMessage={(event) => onMessage(event.nativeEvent.data)}
        onContentProcessDidTerminate={onStopped}
        onRenderProcessGone={onStopped}
        // The document is all there is to load: every other address is a way out of it.
        originWhitelist={["*"]}
        onShouldStartLoadWithRequest={(request) => request.url.startsWith("about:")}
        setSupportMultipleWindows={false}
        // A preview of a link loads its address.
        allowsLinkPreview={false}
        domStorageEnabled={false}
        allowFileAccess={false}
        mediaCapturePermissionGrantType="deny"
        geolocationEnabled={false}
        // The app's insets are the page's own padding, so it draws edge to edge.
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
        decelerationRate={webViewDecelerationRate}
        // The page's own text size: Android would scale it past its layout.
        textZoom={100}
      />
      {quiet ? (
        // Over the page, not in its place: one that was only slow shows up when it is ready.
        <View className="absolute inset-0 bg-screen">
          <ArtifactNotice title={gt`This artifact didn't load`} onRetry={props.onRetry} />
        </View>
      ) : null}
    </WebPageEdge>
  );
}
