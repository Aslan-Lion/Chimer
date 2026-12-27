import { useEffect, useMemo } from "react";
import type { DisplayMessage, MessagePreset, PresentationOptions } from "../../types";
import {
  isDesktopRuntime,
  onDisplayGeometry,
  onDisplayWindowState,
  onMonitorsChanged,
} from "../../services/display";
import { libraryStore } from "../../stores/libraryStore";
import { displayConfigStore } from "../../stores/displayConfigStore";
import { settingsStore } from "../../stores/settingsStore";
import { uiStore } from "../../stores/uiStore";
import {
  applyGeometry,
  applyMonitors,
  applyWindowState,
  refreshDisplay,
  syncDisplayMessage,
  syncPresentationOptions,
} from "../../stores/displayStore";

/**
 * Control-window bridge to the native presentation window.
 *
 * The control window mirrors the native window events into `displayStore` and
 * pushes presentation state down to Rust, which owns it and broadcasts it to the
 * display window. It pushes on two channels so they never clobber one another:
 * the chrome (timer format and style) and the presented message travel
 * separately, so an unrelated style tweak cannot clear a message a remote has
 * placed on screen. Rust therefore owns the presentation state as it owns the
 * timer, and the display window never holds administrative state of its own.
 *
 * This component renders nothing; it only owns the side effects.
 */
export function DisplayWindowManager() {
  const { settings } = settingsStore.use();
  const { previewMessageId } = uiStore.use();
  const { messages } = libraryStore.use();
  const { style } = displayConfigStore.use();

  // Native window events -> store.
  useEffect(() => {
    if (!isDesktopRuntime()) return;

    let cancelled = false;
    const disposers: Array<() => void> = [];

    void (async () => {
      const registered = await Promise.all([
        onDisplayWindowState(applyWindowState),
        onMonitorsChanged(applyMonitors),
        onDisplayGeometry(applyGeometry),
      ]);

      if (cancelled) registered.forEach((off) => off());
      else disposers.push(...registered);
    })();

    void refreshDisplay();

    return () => {
      cancelled = true;
      disposers.forEach((off) => off());
    };
  }, []);

  // Chrome channel: the timer format and the applied style. Its `message` field
  // is always null — Rust keeps the real message slot — so a colour, layout or
  // format change can no longer clear a message that is on screen.
  const chrome = useMemo<PresentationOptions>(
    () => ({
      timerFormat: settings.general.defaultTimerFormat,
      message: null,
      style,
    }),
    [settings.general.defaultTimerFormat, style],
  );

  useEffect(() => {
    void syncPresentationOptions(chrome);
  }, [chrome]);

  // Message channel: the message the operator is previewing on the Messages
  // page. It changes only when the selection — or the message it points at —
  // changes, so an unrelated update never replaces what a remote is showing.
  const previewMessage = useMemo<MessagePreset | null>(
    () => messages.find((message) => message.id === previewMessageId) ?? null,
    [messages, previewMessageId],
  );

  useEffect(() => {
    void syncDisplayMessage(toDisplayMessage(previewMessage));
  }, [previewMessage]);

  return null;
}

/** A library message as the presentation contract expects it. */
function toDisplayMessage(message: MessagePreset | null): DisplayMessage | null {
  if (!message) return null;
  return {
    id: message.id,
    name: message.name,
    text: message.text,
    fontSize: message.fontSize,
    color: message.color,
    backgroundColor: message.backgroundColor,
    position: message.position,
    font: message.font,
    animation: message.animation,
    durationMs: message.durationMs,
  };
}
