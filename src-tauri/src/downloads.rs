//! Tracks running model downloads so each runs once and can be cancelled.
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::collections::HashSet;
use std::sync::Mutex;

#[derive(Default)]
pub struct Downloads {
    active: Mutex<HashSet<String>>,
    cancelled: Mutex<HashSet<String>>,
}

#[derive(Serialize, Clone)]
pub struct Progress {
    pub id: String,
    pub status: String,
    pub completed: u64,
    pub total: u64,
}

pub struct Guard<'a> {
    owner: &'a Downloads,
    id: String,
}

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.owner.active.lock().unwrap().remove(&self.id);
        self.owner.cancelled.lock().unwrap().remove(&self.id);
    }
}

impl Downloads {
    pub fn start(&self, id: &str) -> AppResult<Guard<'_>> {
        if !self.active.lock().unwrap().insert(id.to_string()) {
            return Err(AppError::InvalidInput("That model is already downloading.".into()));
        }
        Ok(Guard { owner: self, id: id.to_string() })
    }

    pub fn cancel(&self, id: &str) {
        if self.active.lock().unwrap().contains(id) {
            self.cancelled.lock().unwrap().insert(id.to_string());
        }
    }

    pub fn is_cancelled(&self, id: &str) -> bool {
        self.cancelled.lock().unwrap().contains(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_run_and_cancel() {
        let d = Downloads::default();
        let g = d.start("a").unwrap();
        assert!(d.start("a").is_err());
        d.cancel("a");
        assert!(d.is_cancelled("a"));
        drop(g);
        assert!(!d.is_cancelled("a"));
        assert!(d.start("a").is_ok());
    }
}
