//! Authoritative timer & session history store.
//!
//! Records completed and stopped timers (including multi-stage session stages)
//! to `history.json` in the platform application-data directory using atomic
//! temporary-file replacement, matching the persistence pattern of [`crate::timer`],
//! [`crate::session`], and [`crate::network`].
//!
//! Missing or corrupted files degrade gracefully to an empty history list so
//! startup never fails.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::events;
use crate::session::engine::SessionEngine;
use crate::timer::state::TimerSnapshot;

/// File the history list is written to inside the application data directory.
pub const HISTORY_FILE: &str = "history.json";

/// Maximum number of records retained so disk usage remains bounded.
const MAX_HISTORY_RECORDS: usize = 1_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryRecord {
    pub id: String,
    pub timer_name: String,
    pub original_duration_ms: i64,
    pub elapsed_ms: i64,
    pub started_at: i64,
    pub ended_at: i64,
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HistoryDocument {
    version: u32,
    #[serde(default)]
    records: Vec<HistoryRecord>,
}

impl Default for HistoryDocument {
    fn default() -> Self {
        Self {
            version: 1,
            records: Vec::new(),
        }
    }
}

/// Authoritative owner of persisted timer/session history.
pub struct HistoryEngine {
    records: Mutex<Vec<HistoryRecord>>,
    store: Mutex<Option<PathBuf>>,
}

impl Default for HistoryEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl HistoryEngine {
    pub fn new() -> Self {
        Self {
            records: Mutex::new(Vec::new()),
            store: Mutex::new(None),
        }
    }

    /// Loads persisted history from disk and remembers the storage path.
    pub fn initialize(&self, app: &AppHandle) {
        let Some(path) = resolve_path(app) else {
            return;
        };

        let loaded = load(&path);
        *self.records() = loaded;
        *self.store() = Some(path);
        self.emit(app);
    }

    pub fn list(&self) -> Vec<HistoryRecord> {
        self.records().clone()
    }

    /// Records a completed countdown from an authoritative [`TimerSnapshot`].
    pub fn record_completed(&self, app: &AppHandle, snapshot: &TimerSnapshot) {
        let session_name = active_session_name(app);
        let Some(record) = record_from_completed_snapshot(snapshot, session_name.as_deref()) else {
            return;
        };

        if self.insert_record(record) {
            self.emit(app);
        }
    }

    /// Records a stopped timer or stopped session stage from an authoritative [`TimerSnapshot`].
    pub fn record_stopped(
        &self,
        app: &AppHandle,
        snapshot: &TimerSnapshot,
        session_name_override: Option<&str>,
    ) {
        let owned_session = if session_name_override.is_none() {
            active_session_name(app)
        } else {
            None
        };
        let session_name = session_name_override.or(owned_session.as_deref());
        let Some(record) = record_from_stopped_snapshot(snapshot, session_name) else {
            return;
        };

        if self.insert_record(record) {
            self.emit(app);
        }
    }

    /// Removes a single record by id and returns the updated list.
    pub fn remove(&self, app: &AppHandle, id: &str) -> Vec<HistoryRecord> {
        let snapshot = {
            let mut guard = self.records();
            let before = guard.len();
            guard.retain(|entry| entry.id != id);
            if guard.len() == before {
                return guard.clone();
            }
            guard.clone()
        };
        self.persist(&snapshot);
        self.emit(app);
        snapshot
    }

    /// Clears every persisted history record and returns the empty list.
    pub fn clear(&self, app: &AppHandle) -> Vec<HistoryRecord> {
        {
            let mut guard = self.records();
            guard.clear();
        }
        self.persist(&[]);
        self.emit(app);
        Vec::new()
    }

    /// Non-destructively imports non-demo user records (for example from a prior
    /// localStorage library) while skipping any duplicate ids.
    pub fn import(&self, app: &AppHandle, incoming: Vec<HistoryRecord>) -> Vec<HistoryRecord> {
        let (changed, snapshot) = {
            let mut guard = self.records();
            let mut changed = false;
            for record in incoming {
                if record.id.trim().is_empty() || record.timer_name.trim().is_empty() {
                    continue;
                }
                if !guard.iter().any(|existing| existing.id == record.id) {
                    guard.push(record);
                    changed = true;
                }
            }
            if changed {
                sort_and_cap(&mut guard);
            }
            (changed, guard.clone())
        };
        if changed {
            self.persist(&snapshot);
            self.emit(app);
        }
        snapshot
    }

    fn insert_record(&self, record: HistoryRecord) -> bool {
        let snapshot = {
            let mut guard = self.records();
            if guard.iter().any(|existing| existing.id == record.id) {
                return false;
            }
            guard.push(record);
            sort_and_cap(&mut guard);
            guard.clone()
        };
        self.persist(&snapshot);
        true
    }

    fn persist(&self, records: &[HistoryRecord]) {
        let path = self.store().clone();
        if let Some(path) = path {
            save(&path, records);
        }
    }

    fn emit(&self, app: &AppHandle) {
        let records = self.list();
        let _ = app.emit(events::HISTORY_CHANGED, &records);
    }

    fn records(&self) -> MutexGuard<'_, Vec<HistoryRecord>> {
        self.records
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn store(&self) -> MutexGuard<'_, Option<PathBuf>> {
        self.store
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

fn active_session_name(app: &AppHandle) -> Option<String> {
    app.try_state::<SessionEngine>().and_then(|engine| {
        let snapshot = engine.current();
        snapshot.session_id.map(|_| snapshot.session_name)
    })
}

fn record_from_completed_snapshot(
    snapshot: &TimerSnapshot,
    session_name: Option<&str>,
) -> Option<HistoryRecord> {
    let timer_id = snapshot.timer_id.as_deref()?;
    if snapshot.duration_ms <= 0 {
        return None;
    }

    let ended_at = snapshot.completed_at.unwrap_or(snapshot.updated_at);
    let elapsed_ms = snapshot.duration_ms;
    let started_at = snapshot
        .started_at
        .unwrap_or_else(|| ended_at.saturating_sub(elapsed_ms));

    Some(HistoryRecord {
        id: format!("hist-{timer_id}-{ended_at}-done"),
        timer_name: format_timer_name(&snapshot.name, session_name),
        original_duration_ms: snapshot.duration_ms,
        elapsed_ms,
        started_at,
        ended_at,
        completed: true,
    })
}

fn record_from_stopped_snapshot(
    snapshot: &TimerSnapshot,
    session_name: Option<&str>,
) -> Option<HistoryRecord> {
    let timer_id = snapshot.timer_id.as_deref()?;
    if snapshot.duration_ms <= 0 {
        return None;
    }

    let ended_at = snapshot.updated_at;
    let elapsed_ms = (snapshot.duration_ms - snapshot.remaining_ms).clamp(0, snapshot.duration_ms);
    let started_at = snapshot
        .started_at
        .unwrap_or_else(|| ended_at.saturating_sub(elapsed_ms));

    Some(HistoryRecord {
        id: format!("hist-{timer_id}-{ended_at}-stop"),
        timer_name: format_timer_name(&snapshot.name, session_name),
        original_duration_ms: snapshot.duration_ms,
        elapsed_ms,
        started_at,
        ended_at,
        completed: false,
    })
}

fn format_timer_name(timer_name: &str, session_name: Option<&str>) -> String {
    match session_name {
        Some(session) if !session.trim().is_empty() && session != timer_name => {
            format!("{session} · {timer_name}")
        }
        _ => timer_name.to_string(),
    }
}

fn sort_and_cap(records: &mut Vec<HistoryRecord>) {
    records.sort_by(|a, b| {
        b.started_at
            .cmp(&a.started_at)
            .then_with(|| b.ended_at.cmp(&a.ended_at))
    });
    if records.len() > MAX_HISTORY_RECORDS {
        records.truncate(MAX_HISTORY_RECORDS);
    }
}

pub fn resolve_path(app: &AppHandle) -> Option<PathBuf> {
    let directory = app.path().app_data_dir().ok()?;
    if fs::create_dir_all(&directory).is_err() {
        return None;
    }
    Some(directory.join(HISTORY_FILE))
}

pub fn load(path: &Path) -> Vec<HistoryRecord> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let Ok(mut doc) = serde_json::from_str::<HistoryDocument>(&raw) else {
        return Vec::new();
    };
    sort_and_cap(&mut doc.records);
    doc.records
}

pub fn save(path: &Path, records: &[HistoryRecord]) {
    let document = HistoryDocument {
        version: 1,
        records: records.to_vec(),
    };
    let Ok(payload) = serde_json::to_string_pretty(&document) else {
        return;
    };
    let temporary = path.with_extension("json.tmp");
    if fs::write(&temporary, payload).is_err() {
        return;
    }
    let _ = fs::rename(&temporary, path);
}

// ---------------------------------------------------------------------------
// IPC commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn history_list(engine: tauri::State<'_, HistoryEngine>) -> Vec<HistoryRecord> {
    engine.list()
}

#[tauri::command]
pub fn history_remove(
    app: AppHandle,
    engine: tauri::State<'_, HistoryEngine>,
    id: String,
) -> Vec<HistoryRecord> {
    engine.remove(&app, &id)
}

#[tauri::command]
pub fn history_clear(
    app: AppHandle,
    engine: tauri::State<'_, HistoryEngine>,
) -> Vec<HistoryRecord> {
    engine.clear(&app)
}

#[tauri::command]
pub fn history_import(
    app: AppHandle,
    engine: tauri::State<'_, HistoryEngine>,
    records: Vec<HistoryRecord>,
) -> Vec<HistoryRecord> {
    engine.import(&app, records)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let mut directory = std::env::temp_dir();
        directory.push(format!("app-timer-history-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&directory);
        fs::create_dir_all(&directory).expect("temp dir is writable");
        directory.join(HISTORY_FILE)
    }

    fn engine_at(path: PathBuf) -> HistoryEngine {
        let loaded = load(&path);
        HistoryEngine {
            records: Mutex::new(loaded),
            store: Mutex::new(Some(path)),
        }
    }

    fn sample(id: &str, started_at: i64, completed: bool) -> HistoryRecord {
        HistoryRecord {
            id: id.to_string(),
            timer_name: "Exam Session".to_string(),
            original_duration_ms: 600_000,
            elapsed_ms: if completed { 600_000 } else { 240_000 },
            started_at,
            ended_at: started_at + if completed { 600_000 } else { 240_000 },
            completed,
        }
    }

    #[test]
    fn saved_history_round_trips_and_recovers_missing_or_corrupt_files() {
        let path = scratch("roundtrip");
        assert!(load(&path).is_empty());

        save(&path, &[sample("h1", 1_000, true), sample("h2", 2_000, false)]);
        let loaded = load(&path);
        assert_eq!(loaded.len(), 2);
        // Sorted newest-first.
        assert_eq!(loaded[0].id, "h2");
        assert_eq!(loaded[1].id, "h1");

        // Corrupt JSON degrades to empty rather than crashing.
        fs::write(&path, "{ invalid json").unwrap();
        assert!(load(&path).is_empty());

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn insert_deduplicates_and_persists_atomically() {
        let path = scratch("dedupe");
        let engine = engine_at(path.clone());

        assert!(engine.insert_record(sample("h1", 1_000, true)));
        assert!(!engine.insert_record(sample("h1", 1_000, true)));
        assert_eq!(engine.list().len(), 1);
        assert!(!path.with_extension("json.tmp").exists());

        let reloaded = load(&path);
        assert_eq!(reloaded.len(), 1);
        assert_eq!(reloaded[0].id, "h1");

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn import_merges_without_duplicating_or_discarding_existing_records() {
        let path = scratch("import");
        let engine = engine_at(path.clone());

        engine.insert_record(sample("existing", 5_000, true));

        // Simulate importing records (including a duplicate and an invalid empty id).
        let incoming = vec![
            sample("existing", 5_000, true),
            sample("legacy-1", 1_000, false),
            sample("", 2_000, true),
        ];

        // Exercise the merge logic directly without an AppHandle.
        {
            let mut guard = engine.records();
            for record in incoming {
                if record.id.trim().is_empty() || record.timer_name.trim().is_empty() {
                    continue;
                }
                if !guard.iter().any(|r| r.id == record.id) {
                    guard.push(record);
                }
            }
            sort_and_cap(&mut guard);
        }
        engine.persist(&engine.list());

        let list = load(&path);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, "existing");
        assert_eq!(list[1].id, "legacy-1");

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn format_timer_name_includes_session_name_when_distinct() {
        assert_eq!(
            format_timer_name("Reading time", Some("Examination Block")),
            "Examination Block · Reading time"
        );
        assert_eq!(format_timer_name("Reading time", None), "Reading time");
        assert_eq!(
            format_timer_name("Reading time", Some("Reading time")),
            "Reading time"
        );
    }

    #[test]
    fn snapshot_conversions_compute_completed_and_stopped_durations() {
        use crate::timer::state::TimerStatus;

        let completed_snap = TimerSnapshot {
            timer_id: Some("t-1".to_string()),
            name: "Keynote".to_string(),
            status: TimerStatus::Completed,
            duration_ms: 900_000,
            remaining_ms: 0,
            progress: 1.0,
            overtime_ms: 15_000,
            started_at: Some(100_000),
            completed_at: Some(1_000_000),
            revision: 5,
            updated_at: 1_015_000,
        };
        let done = record_from_completed_snapshot(&completed_snap, None).expect("completed builds");
        assert!(done.completed);
        assert_eq!(done.original_duration_ms, 900_000);
        assert_eq!(done.elapsed_ms, 900_000);
        assert_eq!(done.started_at, 100_000);
        assert_eq!(done.ended_at, 1_000_000);

        let stopped_snap = TimerSnapshot {
            timer_id: Some("t-2".to_string()),
            name: "Reading".to_string(),
            status: TimerStatus::Stopped,
            duration_ms: 600_000,
            remaining_ms: 180_000,
            progress: 0.7,
            overtime_ms: 0,
            started_at: Some(200_000),
            completed_at: None,
            revision: 3,
            updated_at: 620_000,
        };
        let stopped =
            record_from_stopped_snapshot(&stopped_snap, Some("Exam Block")).expect("stopped builds");
        assert!(!stopped.completed);
        assert_eq!(stopped.timer_name, "Exam Block · Reading");
        assert_eq!(stopped.original_duration_ms, 600_000);
        assert_eq!(stopped.elapsed_ms, 420_000);
        assert_eq!(stopped.started_at, 200_000);
        assert_eq!(stopped.ended_at, 620_000);
    }

    #[test]
    fn sort_and_cap_retains_the_1000_newest_records() {
        let path = scratch("cap");
        let mut records: Vec<HistoryRecord> = (0..1_050)
            .map(|i| sample(&format!("h-{i}"), i as i64 * 1_000, i % 2 == 0))
            .collect();

        sort_and_cap(&mut records);
        assert_eq!(records.len(), MAX_HISTORY_RECORDS);
        assert_eq!(records[0].started_at, 1_049_000);
        assert_eq!(records[MAX_HISTORY_RECORDS - 1].started_at, 50_000);

        save(&path, &records);
        let loaded = load(&path);
        assert_eq!(loaded.len(), MAX_HISTORY_RECORDS);
        assert_eq!(loaded[0].id, "h-1049");

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn updating_existing_file_remove_and_clear_persist_across_reload() {
        let path = scratch("remove-clear");
        let engine = engine_at(path.clone());

        assert!(engine.insert_record(sample("r1", 1_000, true)));
        assert!(engine.insert_record(sample("r2", 2_000, false)));
        assert_eq!(load(&path).len(), 2);

        // Remove r1 while leaving r2 intact and persisted.
        {
            let mut guard = engine.records();
            guard.retain(|r| r.id != "r1");
        }
        engine.persist(&engine.list());
        let after_remove = load(&path);
        assert_eq!(after_remove.len(), 1);
        assert_eq!(after_remove[0].id, "r2");

        // Clear all records and verify persistence stays empty on reload.
        {
            let mut guard = engine.records();
            guard.clear();
        }
        engine.persist(&engine.list());
        assert!(load(&path).is_empty());

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }
}
