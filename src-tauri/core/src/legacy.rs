//! Reads EnVault 1.x vaults (one AES-256-GCM blob keyed directly by the password).

use std::{fs, path::Path};

use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use chrono::{DateTime, Utc};
use hmac::Hmac;
use serde::Deserialize;
use sha2::Sha512;
use zeroize::Zeroizing;

use crate::{
    model::{new_id, Environment, Field, Item, Vault},
    Error, Result,
};

pub const VAULT_FILE: &str = "vault.envault";
const PBKDF2_ITERATIONS: u32 = 600_000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultFile {
    salt: String,
    iv: String,
    auth_tag: String,
    ciphertext: String,
}

#[derive(Deserialize)]
struct VaultData {
    projects: Vec<Project>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Project {
    name: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    icon: String,
    #[serde(default)]
    category: String,
    environments: Vec<LegacyEnvironment>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    is_favorite: bool,
    #[serde(default = "Utc::now")]
    created_at: DateTime<Utc>,
    #[serde(default = "Utc::now")]
    modified_at: DateTime<Utc>,
}

#[derive(Deserialize)]
struct LegacyEnvironment {
    name: String,
    variables: Vec<Variable>,
    #[serde(default)]
    notes: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Variable {
    key: String,
    value: String,
    #[serde(default)]
    is_secret: bool,
    #[serde(default)]
    description: String,
}

/// Decrypts a 1.x vault and converts it: one vault, with one item per former project.
pub fn read(path: &Path, password: &str) -> Result<(Vault, Vec<Item>)> {
    let text = fs::read_to_string(path).map_err(Error::io("Could not read the old vault file"))?;
    let file: VaultFile = serde_json::from_str(&text)
        .map_err(|e| Error::Corrupt(format!("old vault file: {e}")))?;
    let json = decrypt(&file, password)?;
    let data: VaultData = serde_json::from_slice(&json)
        .map_err(|e| Error::Corrupt(format!("old vault contents: {e}")))?;

    let vault = Vault {
        id: new_id(),
        name: "Personal".into(),
        icon: String::new(),
        color: String::new(),
        created_at: Utc::now(),
    };
    let items = data.projects.into_iter().map(|p| convert(p, &vault.id)).collect();
    Ok((vault, items))
}

fn decrypt(file: &VaultFile, password: &str) -> Result<Zeroizing<Vec<u8>>> {
    let decode = |name: &str, value: &str| {
        B64.decode(value).map_err(|_| Error::Corrupt(format!("old vault file: bad {name}")))
    };
    let salt = decode("salt", &file.salt)?;
    let iv = decode("iv", &file.iv)?;
    let mut sealed = decode("ciphertext", &file.ciphertext)?;
    sealed.extend(decode("auth tag", &file.auth_tag)?);
    if iv.len() != 12 {
        return Err(Error::Corrupt("old vault file: bad iv".into()));
    }

    let mut key = Zeroizing::new([0u8; 32]);
    pbkdf2::pbkdf2::<Hmac<Sha512>>(password.as_bytes(), &salt, PBKDF2_ITERATIONS, key.as_mut())
        .map_err(|e| Error::Corrupt(e.to_string()))?;
    Aes256Gcm::new(key.as_ref().into())
        .decrypt(Nonce::from_slice(&iv), sealed.as_ref())
        .map(Zeroizing::new)
        .map_err(|_| Error::WrongPassword)
}

fn convert(project: Project, vault_id: &str) -> Item {
    let mut notes = vec![project.description.trim().to_string()];
    notes.extend(
        project
            .environments
            .iter()
            .filter(|env| !env.notes.trim().is_empty())
            .map(|env| format!("{}: {}", env.name, env.notes.trim())),
    );
    notes.retain(|note| !note.is_empty());

    let icon = project.icon.trim().to_lowercase();
    Item {
        id: new_id(),
        vault_id: vault_id.to_string(),
        title: project.name,
        // 1.x stored a free-text icon search term. The UI resolves it against its catalog.
        provider: (!matches!(icon.as_str(), "" | "folder")).then_some(icon),
        custom_icon: None,
        category: match project.category.as_str() {
            "web-app" | "mobile" | "internal" => Some("project".into()),
            "infrastructure" => Some("hosting".into()),
            "database" => Some("database".into()),
            // "api", "saas" and "other" say less than the provider does.
            _ => None,
        },
        website: String::new(),
        notes: notes.join("\n\n"),
        tags: project.tags,
        favorite: project.is_favorite,
        environments: project
            .environments
            .into_iter()
            .map(|env| Environment {
                id: new_id(),
                name: env.name,
                fields: env
                    .variables
                    .into_iter()
                    .map(|v| Field {
                        id: new_id(),
                        key: v.key,
                        value: Some(v.value),
                        secret: v.is_secret,
                        note: v.description,
                        history: vec![],
                    })
                    .collect(),
            })
            .collect(),
        created_at: project.created_at,
        updated_at: project.modified_at,
        trashed_at: None,
    }
}
