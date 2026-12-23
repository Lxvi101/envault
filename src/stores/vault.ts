import { create } from "zustand";
import { api, handleLocked } from "@/lib/api";
import type { Bootstrap, Item, Vault } from "@/types";

interface VaultState extends Omit<Bootstrap, "status"> {
  status: Bootstrap["status"] | "loading";
  vaults: Vault[];
  /** Secret values in these are null; see `Field.value`. */
  items: Item[];
  unreadable: number;
}

const EMPTY = { vaults: [], items: [], unreadable: 0 };

export const useVault = create<VaultState>(() => ({
  status: "loading",
  folder: "",
  autoUnlock: false,
  hasLegacyFiles: false,
  hasPlaintextPassword: false,
  ...EMPTY,
}));

const upsert = <T extends { id: string }>(list: T[], entry: T) =>
  list.some((e) => e.id === entry.id) ? list.map((e) => (e.id === entry.id ? entry : e)) : [...list, entry];

const storeItem = (item: Item) => {
  useVault.setState(({ items }) => ({ items: upsert(items, item) }));
  return item;
};

export async function refresh() {
  useVault.setState(await api.snapshot());
}

/** Re-reads the account's state, and the items if it is unlocked. */
export async function bootstrap(tryAutoUnlock = false) {
  const state = await api.bootstrap(tryAutoUnlock);
  // Fetch the items first, so the app never flashes an empty list.
  const contents = state.status === "unlocked" ? await api.snapshot() : EMPTY;
  useVault.setState({ ...state, ...contents });
}

export async function unlock(password: string) {
  await api.unlock(password);
  await bootstrap();
}

export async function createVault(password: string) {
  await api.createVault(password);
  await bootstrap();
}

export async function lock() {
  await api.lock();
  await bootstrap();
}

handleLocked(() => useVault.setState({ status: "locked", ...EMPTY }));

/** Saving can surface a conflicting version from another computer as an extra item. */
export async function saveItem(item: Item): Promise<Item> {
  const saved = await api.saveItem(item);
  await refresh();
  return saved;
}

export const setFavorite = async (id: string, favorite: boolean) => storeItem(await api.setFavorite(id, favorite));
export const setTrashed = async (id: string, trashed: boolean) => storeItem(await api.setTrashed(id, trashed));
export const moveItem = async (id: string, vaultId: string) => storeItem(await api.moveItem(id, vaultId));

export async function deleteItem(id: string) {
  await api.deleteItem(id);
  useVault.setState(({ items }) => ({ items: items.filter((item) => item.id !== id) }));
}

export async function saveVault(vault: Vault) {
  const saved = await api.saveVault(vault);
  useVault.setState(({ vaults }) => ({ vaults: upsert(vaults, saved) }));
  return saved;
}

export async function deleteVault(id: string) {
  await api.deleteVault(id);
  useVault.setState(({ vaults }) => ({ vaults: vaults.filter((vault) => vault.id !== id) }));
}
