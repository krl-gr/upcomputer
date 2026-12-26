type SendFeedbackListener = (text?: string) => void;

const listeners = new Set<SendFeedbackListener>();

/**
 * Opens the feedback form in the notifications popover, from anywhere in the app.
 * `text` starts the form, also over an earlier `text`; it never replaces what the person wrote.
 */
export function requestSendFeedback(text?: string): void {
  for (const listener of listeners) listener(text);
}

/** Called on each request; the notifications button listens while it is mounted. */
export function onSendFeedbackRequest(listener: SendFeedbackListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
