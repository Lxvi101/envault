//! Exercises the vault the way the app does, including several computers sharing one folder.

use std::{fs, path::Path};

use envault_core::{Engine, Environment, Error, Field, Item, Status, Vault};
use tempfile::TempDir;

const PASSWORD: &str = "a long enough password";
const V1_VAULT: &str = include_str!("fixtures/v1.envault");
const V1_PASSWORD: &str = "old-password-1";

fn new_engine() -> (TempDir, Engine) {
    let dir = tempfile::tempdir().unwrap();
    let mut engine = Engine::new(dir.path());
    engine.create(PASSWORD).unwrap();
    (dir, engine)
}

fn open(dir: &Path) -> Engine {
    let mut engine = Engine::new(dir);
    engine.unlock(PASSWORD).unwrap();
    engine
}

fn field(key: &str, value: &str) -> Field {
    Field {
        id: String::new(),
        key: key.into(),
        value: Some(value.into()),
        secret: true,
        note: String::new(),
        history: vec![],
    }
}

fn item(engine: &Engine, title: &str, environments: &[(&str, &[(&str, &str)])]) -> Item {
    let now = chrono::Utc::now();
    Item {
        id: String::new(),
        vault_id: engine.snapshot().unwrap().vaults[0].id.clone(),
        title: title.into(),
        provider: None,
        custom_icon: None,
        category: None,
        website: String::new(),
        notes: String::new(),
        tags: vec![],
        favorite: false,
        environments: environments
            .iter()
            .map(|(name, fields)| Environment {
                id: String::new(),
                name: name.to_string(),
                fields: fields.iter().map(|(k, v)| field(k, v)).collect(),
            })
            .collect(),
        created_at: now,
        updated_at: now,
        trashed_at: None,
    }
}

fn titles(engine: &Engine) -> Vec<String> {
    let mut titles: Vec<_> =
        engine.snapshot().unwrap().items.into_iter().map(|i| i.title).collect();
    titles.sort();
    titles
}

fn item_files(dir: &Path) -> Vec<std::path::PathBuf> {
    fs::read_dir(dir.join("vault-v2/items")).unwrap().map(|e| e.unwrap().path()).collect()
}

fn copy_tree(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

// ── Locking ─────────────────────────────────────────────────────────────────────────────────

#[test]
fn a_new_vault_starts_empty_and_survives_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let mut engine = Engine::new(dir.path());
    assert_eq!(engine.status(), Status::New);
    engine.create(PASSWORD).unwrap();
    assert!(engine.snapshot().unwrap().items.is_empty());

    let new = item(&engine, "fal.ai", &[("default", &[("FAL_KEY", "abc")])]);
    let saved = engine.save_item(new).unwrap();
    engine.lock();
    assert_eq!(engine.status(), Status::Locked);
    assert!(matches!(engine.snapshot(), Err(Error::Locked)));

    let mut engine = Engine::new(dir.path());
    assert!(matches!(engine.unlock("not the password"), Err(Error::WrongPassword)));
    assert_eq!(engine.status(), Status::Locked);
    engine.unlock(PASSWORD).unwrap();
    let id = &saved.environments[0].fields[0].id;
    assert_eq!(engine.field_value(&saved.id, id).unwrap(), "abc");
}

#[test]
fn nothing_readable_reaches_the_disk() {
    let (dir, mut engine) = new_engine();
    let mut new = item(&engine, "Super Secret Client", &[("default", &[("FAL_KEY", "hunter2-value")])]);
    new.notes = "private-note".into();
    engine.save_item(new).unwrap();
    for path in item_files(dir.path()) {
        let text = fs::read_to_string(path).unwrap();
        for leak in ["Super Secret", "FAL_KEY", "hunter2", "private-note"] {
            assert!(!text.contains(leak));
        }
    }
}

#[test]
fn changing_the_password_keeps_the_items() {
    let (dir, mut engine) = new_engine();
    let new = item(&engine, "Stripe", &[("default", &[("A", "1")])]);
    engine.save_item(new).unwrap();
    let before: Vec<_> = item_files(dir.path()).iter().map(|p| fs::read(p).unwrap()).collect();

    assert!(matches!(engine.change_password("wrong", "another password"), Err(Error::WrongPassword)));
    assert!(engine.change_password(PASSWORD, "short").is_err());
    engine.change_password(PASSWORD, "another password").unwrap();

    let after: Vec<_> = item_files(dir.path()).iter().map(|p| fs::read(p).unwrap()).collect();
    assert_eq!(before, after, "items must not need re-encryption");
    let mut engine = Engine::new(dir.path());
    assert!(matches!(engine.unlock(PASSWORD), Err(Error::WrongPassword)));
    engine.unlock("another password").unwrap();
    assert_eq!(titles(&engine), ["Stripe"]);
}

#[test]
fn a_device_key_unlocks_only_its_own_vault() {
    let (dir, engine) = new_engine();
    let key = engine.device_key().unwrap();
    let mut again = Engine::new(dir.path());
    again.unlock_with_device_key(&key).unwrap();
    assert_eq!(again.status(), Status::Unlocked);

    let (other_dir, _) = new_engine();
    let mut other = Engine::new(other_dir.path());
    assert!(other.unlock_with_device_key(&key).is_err());
    assert_eq!(other.status(), Status::Locked);
}

// ── Items ───────────────────────────────────────────────────────────────────────────────────

#[test]
fn secrets_are_withheld_and_saving_a_withheld_item_keeps_them() {
    let (_dir, mut engine) = new_engine();
    let mut new = item(&engine, "SendGrid", &[("default", &[("SENDGRID_API_KEY", "SG.x"), ("FROM", "a@b.c")])]);
    new.environments[0].fields[1].secret = false;
    let mut shown = engine.save_item(new).unwrap();
    assert_eq!(shown.environments[0].fields[0].value, None);
    assert_eq!(shown.environments[0].fields[1].value.as_deref(), Some("a@b.c"));

    shown.title = "SendGrid EU".into();
    let shown = engine.save_item(shown).unwrap();
    let full = engine.item(&shown.id).unwrap();
    assert_eq!(full.title, "SendGrid EU");
    assert_eq!(full.environments[0].fields[0].value.as_deref(), Some("SG.x"));
    assert!(full.environments[0].fields[0].history.is_empty());
}

#[test]
fn replaced_values_are_kept_in_history() {
    let (_dir, mut engine) = new_engine();
    let new = item(&engine, "Deepgram", &[("default", &[("DEEPGRAM_API_KEY", "v0")])]);
    let id = engine.save_item(new).unwrap().id;
    for n in 1..=12 {
        let mut full = engine.item(&id).unwrap();
        full.environments[0].fields[0].value = Some(format!("v{n}"));
        // The UI can't rewrite history.
        full.environments[0].fields[0].history.clear();
        engine.save_item(full).unwrap();
    }
    let field_id = engine.item(&id).unwrap().environments[0].fields[0].id.clone();
    let history = engine.field_history(&id, &field_id).unwrap();
    assert_eq!(history.len(), 10);
    assert_eq!(history[0].value.as_deref(), Some("v11"));
    let shown = &engine.snapshot().unwrap().items[0].environments[0].fields[0];
    assert!(shown.history.iter().all(|entry| entry.value.is_none()));
}

#[test]
fn rejects_input_that_would_break_an_env_file() {
    let (_dir, mut engine) = new_engine();
    for (title, fields) in [
        ("", vec![("A", "1")]),
        ("x", vec![("HAS SPACE", "1")]),
        ("x", vec![("A=B", "1")]),
        ("x", vec![("", "1")]),
        ("x", vec![("A", "1"), ("A", "2")]),
    ] {
        let new = item(&engine, title, &[("default", &fields)]);
        assert!(engine.save_item(new).is_err(), "accepted {title:?} {fields:?}");
    }
    assert!(engine.snapshot().unwrap().items.is_empty());
}

#[test]
fn deleting_goes_through_the_trash() {
    let (dir, mut engine) = new_engine();
    let new = item(&engine, "Pika", &[]);
    let id = engine.save_item(new).unwrap().id;
    assert!(engine.delete_item(&id).is_err());
    assert!(engine.set_trashed(&id, true).unwrap().trashed_at.is_some());
    assert!(engine.set_trashed(&id, false).unwrap().trashed_at.is_none());
    engine.set_trashed(&id, true).unwrap();
    engine.delete_item(&id).unwrap();
    assert!(item_files(dir.path()).is_empty());
}

#[test]
fn a_vault_with_items_cannot_be_deleted() {
    let (_dir, mut engine) = new_engine();
    let first = engine.snapshot().unwrap().vaults[0].id.clone();
    assert!(engine.delete_vault(&first).is_err(), "the last vault has to stay");
    let new = Vault { id: "".into(), name: "Client".into(), icon: "".into(), color: "".into(), created_at: chrono::Utc::now() };
    let second = engine.save_vault(new).unwrap().id;
    let new = item(&engine, "x", &[]);
    let id = engine.save_item(new).unwrap().id;
    engine.move_item(&id, &second).unwrap();
    assert!(engine.delete_vault(&second).is_err());
    engine.move_item(&id, &first).unwrap();
    engine.delete_vault(&second).unwrap();
    assert_eq!(engine.snapshot().unwrap().vaults.len(), 1);
}

#[test]
fn ids_from_the_ui_cannot_escape_the_vault_folder() {
    let (dir, mut engine) = new_engine();
    fs::write(dir.path().join("victim.json"), "{}").unwrap();
    assert!(engine.delete_item("../../victim").is_err());
    assert!(engine.set_trashed("../../victim", true).is_err());
    assert!(dir.path().join("victim.json").exists());
}

// ── .env ────────────────────────────────────────────────────────────────────────────────────

#[test]
fn exports_combine_shared_and_environment_fields() {
    let (_dir, mut engine) = new_engine();
    let vault = engine.snapshot().unwrap().vaults[0].id.clone();
    let stripe = item(&engine, "Stripe", &[
        ("default", &[("STRIPE_KEY", "test"), ("STRIPE_VERSION", "1")]),
        ("Production", &[("STRIPE_KEY", "live")]),
    ]);
    engine.save_item(stripe).unwrap();
    let fal = item(&engine, "fal.ai", &[("default", &[("FAL_KEY", "a b")]), ("staging", &[("ONLY_STAGING", "1")])]);
    let fal = engine.save_item(fal).unwrap().id;

    let all = engine.export(&vault, None, "production").unwrap();
    assert_eq!(all.text, "# ── fal.ai ──\nFAL_KEY='a b'\n\n# ── Stripe ──\nSTRIPE_VERSION=1\nSTRIPE_KEY=live\n");
    assert_eq!((all.count, all.conflicts.len()), (3, 0));
    assert_eq!(engine.export(&vault, Some(&fal), "default").unwrap().text, "FAL_KEY='a b'\n");

    let clash = item(&engine, "Other", &[("default", &[("FAL_KEY", "different")])]);
    engine.save_item(clash).unwrap();
    assert_eq!(engine.export(&vault, None, "production").unwrap().conflicts, ["FAL_KEY"]);
}

// ── Several computers ───────────────────────────────────────────────────────────────────────

#[test]
fn changes_from_another_computer_are_picked_up() {
    let (dir, mut a) = new_engine();
    let mut b = open(dir.path());
    let new = item(&a, "From A", &[]);
    let id = a.save_item(new).unwrap().id;
    assert!(!a.reload().unwrap(), "our own writes are not news");
    assert!(b.reload().unwrap());
    assert_eq!(titles(&b), ["From A"]);

    a.set_trashed(&id, true).unwrap();
    a.delete_item(&id).unwrap();
    assert!(b.reload().unwrap());
    assert!(titles(&b).is_empty());
}

#[test]
fn conflicting_edits_keep_both_versions() {
    let (dir, mut a) = new_engine();
    let new = item(&a, "Key", &[("default", &[("K", "original")])]);
    let id = a.save_item(new).unwrap().id;
    let mut b = open(dir.path());

    let edit = |engine: &mut Engine, value: &str| {
        let mut full = engine.item(&id).unwrap();
        full.environments[0].fields[0].value = Some(value.into());
        engine.save_item(full).unwrap();
    };
    edit(&mut a, "from a");
    edit(&mut b, "from b"); // b hasn't seen a's edit

    a.reload().unwrap();
    for engine in [&a, &b] {
        assert_eq!(titles(engine), ["Key", "Key (conflicted copy)"]);
        let values: Vec<_> = engine
            .snapshot()
            .unwrap()
            .items
            .iter()
            .map(|i| engine.field_value(&i.id, &i.environments[0].fields[0].id).unwrap())
            .collect();
        assert!(values.contains(&"from a".to_string()) && values.contains(&"from b".to_string()));
    }
}

#[test]
fn duplicate_files_left_by_a_sync_service_become_items() {
    let (dir, mut a) = new_engine();
    let new = item(&a, "Key", &[("default", &[("K", "one")])]);
    let id = a.save_item(new).unwrap().id;
    let items = dir.path().join("vault-v2/items");
    fs::copy(items.join(format!("{id}.json")), items.join(format!("{id} 2.json"))).unwrap();
    let mut full = a.item(&id).unwrap();
    full.environments[0].fields[0].value = Some("two".into());
    a.save_item(full).unwrap();

    // Two computers that both notice the duplicate must not create two copies.
    let copy = tempfile::tempdir().unwrap();
    copy_tree(dir.path(), copy.path());
    let mut b = open(copy.path());
    a.reload().unwrap();
    copy_tree(copy.path(), dir.path());
    a.reload().unwrap();
    b.reload().unwrap();
    assert_eq!(titles(&a), ["Key", "Key (conflicted copy)"]);
    assert_eq!(titles(&b), ["Key", "Key (conflicted copy)"]);
}

#[test]
fn a_damaged_file_is_reported_and_does_not_hide_the_rest() {
    let (dir, mut a) = new_engine();
    let new = item(&a, "Good", &[]);
    a.save_item(new).unwrap();
    let new = item(&a, "Damaged", &[]);
    let id = a.save_item(new).unwrap().id;
    fs::write(dir.path().join(format!("vault-v2/items/{id}.json")), "{ trunc").unwrap();

    a.reload().unwrap();
    assert_eq!(titles(&a), ["Damaged", "Good"], "the version in memory stays available");
    assert_eq!(a.snapshot().unwrap().unreadable, 1);
    let fresh = open(dir.path());
    assert_eq!(titles(&fresh), ["Good"]);
    assert_eq!(fresh.snapshot().unwrap().unreadable, 1);
}

#[test]
fn a_file_offloaded_by_icloud_does_not_look_deleted() {
    let (dir, mut a) = new_engine();
    let new = item(&a, "Key", &[]);
    let id = a.save_item(new).unwrap().id;
    let items = dir.path().join("vault-v2/items");
    fs::rename(items.join(format!("{id}.json")), items.join(format!(".{id}.json.icloud"))).unwrap();
    a.reload().unwrap();
    assert_eq!(titles(&a), ["Key"]);
}

#[test]
fn swapping_two_files_is_detected() {
    let (dir, mut a) = new_engine();
    let new = item(&a, "One", &[]);
    let one = a.save_item(new).unwrap().id;
    let new = item(&a, "Two", &[]);
    let two = a.save_item(new).unwrap().id;
    let path = |id: &str| dir.path().join(format!("vault-v2/items/{id}.json"));
    let swapped = fs::read_to_string(path(&one)).unwrap().replace(&one, &two);
    fs::write(path(&two), swapped).unwrap();
    let fresh = open(dir.path());
    assert_eq!(titles(&fresh), ["One"]);
    assert_eq!(fresh.snapshot().unwrap().unreadable, 1);
}

#[test]
fn refuses_to_start_over_while_the_account_file_is_missing() {
    let (dir, mut a) = new_engine();
    let new = item(&a, "Precious", &[]);
    a.save_item(new).unwrap();
    fs::remove_file(dir.path().join("vault-v2/account.json")).unwrap();
    let mut engine = Engine::new(dir.path());
    assert_eq!(engine.status(), Status::Incomplete);
    assert!(engine.create(PASSWORD).is_err());
    assert!(engine.unlock(PASSWORD).is_err());
}

// ── Upgrading from 1.x ──────────────────────────────────────────────────────────────────────

fn legacy_folder() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("vault.envault"), V1_VAULT).unwrap();
    dir
}

#[test]
fn a_1x_vault_is_upgraded_without_losing_anything() {
    let dir = legacy_folder();
    let mut engine = Engine::new(dir.path());
    assert_eq!(engine.status(), Status::Legacy);
    assert!(engine.create(PASSWORD).is_err(), "must not start over next to an old vault");
    engine.unlock(V1_PASSWORD).unwrap();

    let snapshot = engine.snapshot().unwrap();
    assert_eq!((snapshot.items.len(), snapshot.vaults.len(), snapshot.unreadable), (2, 1, 0));
    let find = |title: &str| {
        let id = &snapshot.items.iter().find(|i| i.title == title).unwrap().id;
        engine.item(id).unwrap()
    };

    let aws = find("Production API Keys");
    assert_eq!(aws.provider.as_deref(), Some("aws"));
    assert_eq!(aws.tags, ["production", "aws"]);
    assert!(aws.favorite);
    assert_eq!(aws.notes, "Core keys\n\nproduction: handle with care");
    assert_eq!(aws.updated_at.to_rfc3339(), "2026-02-03T04:05:06+00:00");
    let names: Vec<_> = aws.environments.iter().map(|e| e.name.as_str()).collect();
    assert_eq!(names, ["production", "staging"]);
    let secret = &aws.environments[0].fields[0];
    assert_eq!(secret.value.as_deref(), Some("wJalr+/=\"quoted\" 🔑"));
    assert_eq!((secret.secret, secret.note.as_str()), (true, "IAM secret"));
    assert!(!aws.environments[0].fields[1].secret);

    let frontend = find("Frontend");
    assert_eq!((frontend.provider, frontend.category.as_deref()), (None, Some("project")));

    // The old file is left alone as a backup until the user deletes it.
    assert_eq!(fs::read_to_string(dir.path().join("vault.envault")).unwrap(), V1_VAULT);
    engine.lock();
    assert_eq!(engine.status(), Status::Locked);
    engine.unlock(V1_PASSWORD).unwrap();
    assert_eq!(engine.snapshot().unwrap().items.len(), 2);
    engine.delete_legacy_file().unwrap();
    assert!(!engine.has_legacy_file());
}

#[test]
fn a_wrong_password_leaves_the_old_vault_untouched() {
    let dir = legacy_folder();
    let mut engine = Engine::new(dir.path());
    assert!(matches!(engine.unlock("nope nope nope"), Err(Error::WrongPassword)));
    assert_eq!(engine.status(), Status::Legacy);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
}
