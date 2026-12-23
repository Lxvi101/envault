//! The EnVault vault engine.
//!
//! The design follows Bitwarden's: a master password never encrypts data directly. It unwraps a
//! random *user key*, which wraps a random *item key* per item, which encrypts that item. Items are
//! separate files, so saving one never rewrites the others.

pub mod crypto;
pub mod dotenv;
pub mod legacy;
pub mod model;
pub mod store;
pub mod vault;

pub use model::{Environment, Field, HistoryEntry, Item, Vault};
pub use vault::{Engine, Snapshot, Status};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("The vault is locked")]
    Locked,
    #[error("Incorrect password")]
    WrongPassword,
    #[error("{0}")]
    Invalid(String),
    #[error("{0} not found")]
    NotFound(&'static str),
    #[error("The vault data is damaged: {0}")]
    Corrupt(String),
    #[error("{context}: {source}")]
    Io {
        context: String,
        source: std::io::Error,
    },
}

impl Error {
    pub(crate) fn io(context: impl Into<String>) -> impl FnOnce(std::io::Error) -> Error {
        let context = context.into();
        move |source| Error::Io { context, source }
    }
}

pub type Result<T> = std::result::Result<T, Error>;
