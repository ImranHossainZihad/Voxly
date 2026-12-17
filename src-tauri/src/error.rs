use serde::Serialize;

/// Error sent to the UI as `{ kind, message }`. Messages never contain user text.
#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "kind", content = "message", rename_all = "snake_case")]
pub enum AppError {
    NoApiKey(String),
    InvalidInput(String),
    Network(String),
    Provider(String),
    Permission(String),
    Internal(String),
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn internal(e: impl std::fmt::Display) -> Self {
        AppError::Internal(e.to_string())
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AppError::NoApiKey(m) | AppError::InvalidInput(m) | AppError::Network(m)
            | AppError::Provider(m) | AppError::Permission(m) | AppError::Internal(m) => f.write_str(m),
        }
    }
}

impl std::error::Error for AppError {}
