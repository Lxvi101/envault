//! What a vault contains. These types are serialized both into the encrypted files and to the UI.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// The environment whose fields apply everywhere, unless a named environment overrides them.
pub const SHARED_ENVIRONMENT: &str = "default";

/// How many superseded values are kept per field.
pub const HISTORY_LIMIT: usize = 10;

pub fn new_id() -> String {
    Uuid::new_v4().to_string()
}

/// A container for items: usually one per app or client.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Vault {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub icon: String,
    #[serde(default)]
    pub color: String,
    #[serde(default = "Utc::now")]
    pub created_at: DateTime<Utc>,
}

/// One service's credentials, or one app's variables.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    #[serde(default)]
    pub id: String,
    pub vault_id: String,
    pub title: String,
    /// Provider id from the UI's catalog. Decides the icon and suggested fields.
    #[serde(default)]
    pub provider: Option<String>,
    /// A user-supplied image as a `data:` URL. Overrides the provider's icon.
    #[serde(default)]
    pub custom_icon: Option<String>,
    /// Overrides the provider's category.
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub website: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub favorite: bool,
    pub environments: Vec<Environment>,
    #[serde(default = "Utc::now")]
    pub created_at: DateTime<Utc>,
    #[serde(default = "Utc::now")]
    pub updated_at: DateTime<Utc>,
    #[serde(default)]
    pub trashed_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub fields: Vec<Field>,
}

impl Environment {
    pub fn is_shared(&self) -> bool {
        self.name.trim().eq_ignore_ascii_case(SHARED_ENVIRONMENT)
    }

    pub fn is_named(&self, name: &str) -> bool {
        self.name.trim().eq_ignore_ascii_case(name.trim())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Field {
    #[serde(default)]
    pub id: String,
    pub key: String,
    /// `None` only ever crosses the UI boundary: it means "secret, not sent" on the way out and
    /// "leave the stored value alone" on the way in.
    #[serde(default)]
    pub value: Option<String>,
    #[serde(default)]
    pub secret: bool,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub history: Vec<HistoryEntry>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    #[serde(default)]
    pub value: Option<String>,
    pub replaced_at: DateTime<Utc>,
}

impl Item {
    pub fn fields(&self) -> impl Iterator<Item = &Field> {
        self.environments.iter().flat_map(|env| &env.fields)
    }

    pub fn field(&self, id: &str) -> Option<&Field> {
        self.fields().find(|field| field.id == id)
    }

    /// A copy that is safe to hand to the UI for display: secret values are withheld.
    pub fn masked(&self) -> Item {
        let mut item = self.clone();
        for field in item.environments.iter_mut().flat_map(|env| &mut env.fields) {
            if field.secret {
                // An empty secret carries no information, and the UI wants to show it as empty.
                field.value = field.value.take().filter(String::is_empty);
            }
            for entry in &mut field.history {
                entry.value = None;
            }
        }
        item
    }
}
