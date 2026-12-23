/** Mirrors `src-tauri/core/src/model.rs`. */

export interface Vault {
  id: string;
  name: string;
  icon: string;
  color: string;
  createdAt: string;
}

export interface Item {
  id: string;
  vaultId: string;
  title: string;
  provider: string | null;
  customIcon: string | null;
  category: string | null;
  website: string;
  notes: string;
  tags: string[];
  favorite: boolean;
  environments: Environment[];
  createdAt: string;
  updatedAt: string;
  trashedAt: string | null;
}

export interface Environment {
  id: string;
  name: string;
  fields: Field[];
}

export interface Field {
  id: string;
  key: string;
  /** Null when it is secret and hasn't been asked for. Sending null back keeps the stored value. */
  value: string | null;
  secret: boolean;
  note: string;
  history: HistoryEntry[];
}

export interface HistoryEntry {
  value: string | null;
  replacedAt: string;
}

export interface Snapshot {
  vaults: Vault[];
  items: Item[];
  unreadable: number;
}

export type Status = "new" | "legacy" | "incomplete" | "locked" | "unlocked";

export interface Bootstrap {
  status: Status;
  folder: string;
  autoUnlock: boolean;
  hasLegacyFiles: boolean;
  hasPlaintextPassword: boolean;
}

export interface ExportScope {
  vaultId: string;
  itemId: string | null;
  environment: string;
}
