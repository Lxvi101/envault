import { api } from "@/lib/api";
import { useSettings } from "@/stores/settings";
import { attempt, toast } from "@/stores/toasts";
import { edit, openDialog, reveal } from "@/stores/ui";
import { deleteItem, saveItem, setTrashed, useVault } from "@/stores/vault";
import type { Field, Item } from "@/types";
import { newId, primaryField, SHARED } from "./items";

const clearAfter = () => useSettings.getState().clearClipboardSeconds;

export async function copyField(item: Item, field: Field) {
  if (await attempt(() => api.copyField(item.id, field.id, field.secret ? clearAfter() : 0))) toast(`Copied ${field.key}`);
}

export async function copyPrimary(item: Item) {
  const field = primaryField(item);
  if (field) await copyField(item, field);
  else toast("This item has nothing to copy");
}

export async function copyText(text: string, what: string, secret = false) {
  if (await attempt(() => api.copyText(text, secret ? clearAfter() : 0))) toast(`Copied ${what}`);
}

export async function startEditing(item: Item) {
  await attempt(async () => edit(await api.getItem(item.id)));
}

/** Copies the whole item, secrets included, as a new one. */
export async function duplicate(item: Item) {
  await attempt(async () => {
    const full = await api.getItem(item.id);
    const copy = await saveItem({
      ...full,
      id: "",
      title: `${full.title} copy`,
      favorite: false,
      environments: full.environments.map((env) => ({
        ...env,
        id: newId(),
        fields: env.fields.map((field) => ({ ...field, id: newId(), history: [] })),
      })),
    });
    reveal(copy);
  });
}

export async function trash(item: Item) {
  if (await attempt(() => setTrashed(item.id, true))) {
    toast(`Moved “${item.title}” to the trash`, {
      action: { label: "Undo", run: () => void attempt(() => setTrashed(item.id, false)) },
    });
  }
}

export function confirmDelete(item: Item) {
  openDialog({
    kind: "confirm",
    title: `Delete “${item.title}”?`,
    message: "This deletes the item and all its values for good. It can't be undone.",
    action: "Delete forever",
    run: () => deleteItem(item.id),
  });
}

export function confirmEmptyTrash() {
  const trashed = useVault.getState().items.filter((item) => item.trashedAt);
  openDialog({
    kind: "confirm",
    title: "Empty the trash?",
    message: `This deletes ${trashed.length === 1 ? "1 item" : `${trashed.length} items`} for good. It can't be undone.`,
    action: "Delete forever",
    run: async () => {
      for (const item of trashed) await deleteItem(item.id);
    },
  });
}

export const exportItem = (item: Item, environment = item.environments[0]?.name ?? SHARED) =>
  openDialog({ kind: "export", scope: { vaultId: item.vaultId, itemId: item.id, environment } });

export const openLink = (url: string) => attempt(() => api.openUrl(url));
