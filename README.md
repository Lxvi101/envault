# EnVault

A desktop vault for API keys and `.env` variables. It looks and works like 1Password, encrypts like
Bitwarden, and knows what the variables of 230+ services are called.

- **Add a key in seconds.** Pick a service, or paste a key and let EnVault recognize it. The logo, website and
  variable names fill themselves in. Services it doesn't know in detail still get a logo from a set of 6,600.
- **Import a `.env`.** Paste it or drop the file on the window, and it is sorted into one item per service.
- **Environments.** Values apply everywhere unless production, staging or development overrides them.
- **Get things out again.** Quick access (⌘K) copies a secret; any item or vault can be copied or saved as `.env`.
- **Previous values, trash, tags, favorites, several vaults.**
- **Nothing leaves your computer** except as encrypted files in your vault folder.

## Shortcuts

On Windows and Linux, use Ctrl.

| | | | |
|---|---|---|---|
| ⌘K | Quick access | ⌘C | Copy the selected item's secret |
| ⌘F | Search | ⌘E, ⌘S, Esc | Edit, save, cancel |
| ⌘N | New item | ⌘⌫ | Move to trash |
| ⌘I | Import `.env` | ⌘L, ⌘, | Lock, settings |

## How it is stored

The vault folder is `iCloud Drive/EnVault` on a Mac and `~/.envault/data` elsewhere. Set `ENVAULT_DIR` to use
another folder, such as one that Dropbox or Syncthing keeps in sync.

```
vault-v2/
  account.json      how to derive the key from the password, and the wrapped user key
  items/<id>.json   one encrypted item per file
  vaults/<id>.json
```

The key hierarchy and the `2.iv|data|mac` format are those of Bitwarden:

1. Argon2id turns the password into a master key, which HKDF stretches to 512 bits.
2. That unwraps a random user key. Changing the password only wraps this key again.
3. The user key unwraps each item's own key, which encrypts the item with AES-256-CBC and HMAC-SHA256.

Every item is a file of its own, so edits to different items on two computers never collide. If both changed the same
item, EnVault keeps both versions. File names and timestamps are visible to anyone with access to the folder; titles,
variable names, values and notes are not.

The interface never receives secrets it doesn't show: they are masked in the Rust process, which also does the
copying.

## Upgrading from EnVault 1

Enter your password once, and the old vault is converted. `vault.envault` stays behind as a backup until you delete it
in Settings. Update all your computers at the same time, because EnVault 1 keeps writing to the old file, which EnVault 2
doesn't read again.

If you used "YOLO mode", version 1 saved your password unencrypted in the vault folder. EnVault 2 uses the system
keychain instead. Delete the old files in Settings, then change your password.

## Development

Needs Node, pnpm, Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
pnpm install
pnpm tauri dev      # run
pnpm tauri build    # package
pnpm test           # services and .env recognition
pnpm test:rust      # encryption, storage, migration
```

Set `ENVAULT_DIR` to an empty folder while developing, to keep away from your real vault.

| Where | What |
|---|---|
| `src-tauri/core` | Encryption, storage, `.env` parsing and the version 1 import. Doesn't depend on Tauri. |
| `src-tauri/src` | The app around it: commands, clipboard, keychain, watching the folder |
| `src/providers` | Services, their variables and how to recognize them |
| `src/components`, `src/stores` | The interface |

### Adding a service

Add an entry to `src/providers/catalog.ts`. The logo comes from [`@thesvg/icons`](https://github.com/glincker/thesvg)
if it has one with the same id; otherwise put an SVG in `assets/icons/<id>.svg` and run `pnpm icons:select`. Logos are
trademarks of their owners.
