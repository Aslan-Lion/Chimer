import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauriRuntime } from "./backend";

export const HISTORY_CHANGED = "history://changed";

export interface HistoryRecord {
  id: string;
  timerName: string;
  originalDurationMs: number;
  elapsedMs: number;
  startedAt: number;
  endedAt: number;
  completed: boolean;
}

export async function listHistory(): Promise<HistoryRecord[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryRecord[]>("history_list");
}

export async function removeHistoryItem(id: string): Promise<HistoryRecord[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryRecord[]>("history_remove", { id });
}

export async function clearHistoryItems(): Promise<HistoryRecord[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryRecord[]>("history_clear");
}

export async function importHistoryItems(records: HistoryRecord[]): Promise<HistoryRecord[]> {
  if (!isTauriRuntime() || records.length === 0) return [];
  return invoke<HistoryRecord[]>("history_import", { records });
}

export function onHistoryChanged(
  handler: (records: HistoryRecord[]) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return Promise.resolve(() => undefined);
  return listen<HistoryRecord[]>(HISTORY_CHANGED, (event) => handler(event.payload));
}
