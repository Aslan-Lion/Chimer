import { createStore } from "./createStore";
import {
  clearHistoryItems,
  importHistoryItems,
  listHistory,
  onHistoryChanged,
  removeHistoryItem,
  type HistoryRecord,
} from "../services/history";
import { isControlWindow, isTauriRuntime } from "../services/backend";
import { clearLegacyUserHistory, getLegacyUserHistory } from "./libraryStore";

export type { HistoryRecord } from "../services/history";

interface HistoryStoreState {
  records: HistoryRecord[];
}

export const historyStore = createStore<HistoryStoreState>({
  records: [],
});

function applyHistory(records: HistoryRecord[]): void {
  historyStore.set({ records });
}

/**
 * Attaches the Rust history store to the control window, migrates any non-demo
 * records from legacy `localStorage` once without touching user data, and
 * loads the authoritative persisted records.
 */
export async function startHistoryBridge(): Promise<() => void> {
  if (!isControlWindow() || !isTauriRuntime()) {
    return () => undefined;
  }

  const unlisten = await onHistoryChanged(applyHistory);

  const legacy = getLegacyUserHistory();
  if (legacy.length > 0) {
    try {
      applyHistory(await importHistoryItems(legacy));
      clearLegacyUserHistory();
    } catch {
      /* Preserve unmigrated records in localStorage if import fails transiently. */
    }
  } else {
    clearLegacyUserHistory();
  }

  try {
    applyHistory(await listHistory());
  } catch {
    /* Startup stays resilient even if IPC read fails transiently. */
  }

  return unlisten;
}

export async function removeHistoryRecord(id: string): Promise<void> {
  try {
    applyHistory(await removeHistoryItem(id));
  } catch {
    /* Keep UI responsive if removal fails. */
  }
}

export async function clearHistory(): Promise<void> {
  try {
    applyHistory(await clearHistoryItems());
  } catch {
    /* Keep UI responsive if clear fails. */
  }
}
