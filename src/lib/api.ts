import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { EnvEntry } from "@/providers";
import type { Bootstrap, ExportScope, HistoryEntry, Item, Snapshot, Vault } from "@/types";

export class ApiError extends Error {
  constructor(
    readonly code: "locked" | "wrongPassword" | "other",
    message: string,
  ) {
    super(message);
  }
}

let onLocked = () => {};

/** Registers what to do when a command fails because the vault has been locked meanwhile. */
export function handleLocked(handler: () => void) {
  onLocked = handler;
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    const error =
      e && typeof e === "object" && "code" in e && "message" in e
        ? new ApiError(e.code as ApiError["code"], String(e.message))
        : new ApiError("other", String(e));
    if (error.code === "locked") onLocked();
    throw error;
  }
}

/** Wraps `src-tauri/src/commands.rs`. */
export const api = {
  bootstrap: (tryAutoUnlock: boolean) => call<Bootstrap>("bootstrap", { tryAutoUnlock }),
  createVault: (password: string) => call<void>("create_vault", { password }),
  unlock: (password: string) => call<void>("unlock", { password }),
  lock: () => call<void>("lock"),
  changePassword: (current: string, next: string) => call<void>("change_password", { current, new: next }),
  setAutoUnlock: (enabled: boolean) => call<void>("set_auto_unlock", { enabled }),
  deleteLegacyFiles: (password: string) => call<void>("delete_legacy_files", { password }),

  snapshot: () => call<Snapshot>("snapshot"),
  getItem: (id: string) => call<Item>("get_item", { id }),
  revealField: (itemId: string, fieldId: string) => call<string>("reveal_field", { itemId, fieldId }),
  fieldHistory: (itemId: string, fieldId: string) => call<HistoryEntry[]>("field_history", { itemId, fieldId }),
  saveItem: (item: Item) => call<Item>("save_item", { item }),
  setFavorite: (id: string, favorite: boolean) => call<Item>("set_favorite", { id, favorite }),
  setTrashed: (id: string, trashed: boolean) => call<Item>("set_trashed", { id, trashed }),
  moveItem: (id: string, vaultId: string) => call<Item>("move_item", { id, vaultId }),
  deleteItem: (id: string) => call<void>("delete_item", { id }),
  saveVault: (vault: Vault) => call<Vault>("save_vault", { vault }),
  deleteVault: (id: string) => call<void>("delete_vault", { id }),

  parseEnv: (text: string) => call<EnvEntry[]>("parse_env", { text }),
  pickEnvFile: () => call<string | null>("pick_env_file"),
  exportEnv: (scope: ExportScope) => call<{ count: number; conflicts: string[] }>("export_env", { scope }),
  copyEnv: (scope: ExportScope, clearAfterSecs: number) => call<number>("copy_env", { scope, clearAfterSecs }),
  saveEnvFile: (scope: ExportScope) => call<string | null>("save_env_file", { scope }),
  copyField: (itemId: string, fieldId: string, clearAfterSecs: number) =>
    call<void>("copy_field", { itemId, fieldId, clearAfterSecs }),
  copyText: (text: string, clearAfterSecs = 0) => call<void>("copy_text", { text, clearAfterSecs }),

  openUrl: (url: string) => openUrl(url),
  onVaultChanged: (handler: () => void) => listen("vault-changed", handler),
};
