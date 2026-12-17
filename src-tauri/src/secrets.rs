//! API keys live only in the OS credential store (macOS Keychain / Windows Credential Manager).
use crate::error::{AppError, AppResult};

const SERVICE: &str = "ai.voxly.app";

fn entry(provider: &str) -> AppResult<keyring::Entry> {
    keyring::Entry::new(SERVICE, &format!("{provider}_api_key")).map_err(AppError::internal)
}

pub fn get(provider: &str) -> AppResult<String> {
    match entry(provider)?.get_password() {
        Ok(k) if !k.trim().is_empty() => Ok(k),
        Ok(_) | Err(keyring::Error::NoEntry) => Err(AppError::NoApiKey(
            "Add your API key in Settings → AI.".into(),
        )),
        Err(e) => Err(AppError::internal(e)),
    }
}

pub fn set(provider: &str, key: &str) -> AppResult<()> {
    let key = key.trim();
    if key.is_empty() || key.len() > 512 || key.chars().any(char::is_whitespace) {
        return Err(AppError::InvalidInput("That doesn't look like a valid API key.".into()));
    }
    entry(provider)?.set_password(key).map_err(AppError::internal)
}

pub fn delete(provider: &str) -> AppResult<()> {
    match entry(provider)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(AppError::internal(e)),
    }
}
