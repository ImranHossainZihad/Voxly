//! Local-only translation history (SQLite).
use crate::error::{AppError, AppResult};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

pub struct History(pub Mutex<Connection>);

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    #[serde(default)]
    pub id: i64,
    pub source_text: String,
    pub result_text: String,
    pub input_type: String, // "text" | "voice"
    pub tone: String,
    #[serde(default)]
    pub created_at: i64, // unix ms
}

impl History {
    pub fn open(path: &Path) -> AppResult<Self> {
        Self::init(Connection::open(path).map_err(AppError::internal)?)
    }

    pub fn init(conn: Connection) -> AppResult<Self> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_text TEXT NOT NULL,
                result_text TEXT NOT NULL,
                input_type TEXT NOT NULL,
                tone TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS history_created ON history(created_at DESC);",
        )
        .map_err(AppError::internal)?;
        Ok(Self(Mutex::new(conn)))
    }

    fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn add(&self, e: &Entry, now_ms: i64) -> AppResult<i64> {
        let c = self.conn();
        c.execute(
            "INSERT INTO history (source_text, result_text, input_type, tone, created_at) VALUES (?1,?2,?3,?4,?5)",
            params![e.source_text, e.result_text, e.input_type, e.tone, now_ms],
        )
        .map_err(AppError::internal)?;
        Ok(c.last_insert_rowid())
    }

    pub fn list(&self, query: &str, limit: u32) -> AppResult<Vec<Entry>> {
        let c = self.conn();
        let like = format!("%{}%", query.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
        let mut st = c
            .prepare(
                "SELECT id, source_text, result_text, input_type, tone, created_at FROM history
                 WHERE ?1 = '%%' OR source_text LIKE ?1 ESCAPE '\\' OR result_text LIKE ?1 ESCAPE '\\'
                 ORDER BY created_at DESC, id DESC LIMIT ?2",
            )
            .map_err(AppError::internal)?;
        let rows = st
            .query_map(params![like, limit], |r| {
                Ok(Entry {
                    id: r.get(0)?,
                    source_text: r.get(1)?,
                    result_text: r.get(2)?,
                    input_type: r.get(3)?,
                    tone: r.get(4)?,
                    created_at: r.get(5)?,
                })
            })
            .map_err(AppError::internal)?;
        rows.collect::<Result<_, _>>().map_err(AppError::internal)
    }

    pub fn delete(&self, id: i64) -> AppResult<()> {
        self.conn()
            .execute("DELETE FROM history WHERE id = ?1", params![id])
            .map_err(AppError::internal)?;
        Ok(())
    }

    pub fn clear(&self) -> AppResult<()> {
        self.conn()
            .execute_batch("DELETE FROM history; VACUUM;")
            .map_err(AppError::internal)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(src: &str, out: &str) -> Entry {
        Entry { id: 0, source_text: src.into(), result_text: out.into(), input_type: "text".into(), tone: "professional".into(), created_at: 0 }
    }

    #[test]
    fn crud_and_search() {
        let h = History::init(Connection::open_in_memory().unwrap()).unwrap();
        let a = h.add(&entry("আমি কাজ করছি", "I'm working"), 1).unwrap();
        h.add(&entry("ধন্যবাদ", "Thank you 100%"), 2).unwrap();

        let all = h.list("", 50).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].result_text, "Thank you 100%"); // newest first

        assert_eq!(h.list("কাজ", 50).unwrap().len(), 1);
        assert_eq!(h.list("100%", 50).unwrap().len(), 1);
        assert_eq!(h.list("%", 50).unwrap().len(), 1); // % is literal, not a wildcard

        h.delete(a).unwrap();
        assert_eq!(h.list("", 50).unwrap().len(), 1);
        h.clear().unwrap();
        assert!(h.list("", 50).unwrap().is_empty());
    }
}
