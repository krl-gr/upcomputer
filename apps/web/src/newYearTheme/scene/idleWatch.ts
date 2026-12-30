const INPUTS = ["pointermove", "pointerdown", "wheel", "keydown", "touchstart"] as const;

export interface IdleWatch {
  readonly isIdle: () => boolean;
  /** Counts as a touch: a sent message, or coming back to the window. */
  readonly note: () => void;
  readonly stop: () => void;
}

/**
 * Calls `onChange` when nobody has touched the window for `idleMs`, and again at the next touch. An
 * input only notes the time; one timer looks at it, at most once per `idleMs`, and none while idle.
 */
export function watchIdle(idleMs: number, onChange: () => void): IdleWatch {
  let touchedAt = performance.now();
  let idle = false;
  let timer = 0;
  const look = () => {
    const left = touchedAt + idleMs - performance.now();
    if (left > 0) {
      timer = window.setTimeout(look, left);
      return;
    }
    idle = true;
    onChange();
  };
  const note = () => {
    touchedAt = performance.now();
    if (!idle) return;
    idle = false;
    timer = window.setTimeout(look, idleMs);
    onChange();
  };
  timer = window.setTimeout(look, idleMs);
  for (const input of INPUTS) {
    window.addEventListener(input, note, { capture: true, passive: true });
  }
  return {
    isIdle: () => idle,
    note,
    stop: () => {
      clearTimeout(timer);
      for (const input of INPUTS) window.removeEventListener(input, note, { capture: true });
    },
  };
}
