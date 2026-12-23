import { create } from "zustand";
import type { Category } from "@/providers";
import type { ExportScope, Item, Vault } from "@/types";

/** What the sidebar has selected. */
export type Scope =
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "vault"; id: string }
  | { kind: "tag"; tag: string }
  | { kind: "trash" };

export type DialogState =
  | { kind: "newItem" }
  | { kind: "import"; text?: string }
  | { kind: "export"; scope: ExportScope }
  | { kind: "vault"; vault: Vault | null }
  | { kind: "settings" }
  | { kind: "quickAccess" }
  | { kind: "discard"; proceed: () => void }
  | { kind: "confirm"; title: string; message: string; action: string; run: () => Promise<unknown> };

interface UiState {
  scope: Scope;
  category: Category | null;
  query: string;
  selectedId: string | null;
  /** The item being created or edited, as it was when editing began. */
  editing: Item | null;
  /** Whether the editor has unsaved changes. */
  dirty: boolean;
  dialog: DialogState | null;
}

const INITIAL: UiState = {
  scope: { kind: "all" },
  category: null,
  query: "",
  selectedId: null,
  editing: null,
  dirty: false,
  dialog: null,
};

export const useUi = create<UiState>(() => INITIAL);

export const resetUi = () => useUi.setState(INITIAL, true);

export const openDialog = (dialog: DialogState) => useUi.setState({ dialog });
export const closeDialog = () => useUi.setState({ dialog: null });

export const stopEditing = () => useUi.setState({ editing: null, dirty: false });

/** Runs `proceed` right away, or after asking, if that would throw away unsaved changes. */
export function leaveEditor(proceed: () => void) {
  const go = () => {
    stopEditing();
    proceed();
  };
  if (useUi.getState().dirty) openDialog({ kind: "discard", proceed: go });
  else go();
}

export function select(id: string | null) {
  if (id === useUi.getState().selectedId && !useUi.getState().editing) return;
  leaveEditor(() => useUi.setState({ selectedId: id }));
}

export function setScope(scope: Scope) {
  leaveEditor(() => useUi.setState({ scope, category: null, selectedId: null }));
}

export const edit = (item: Item) => leaveEditor(() => useUi.setState({ editing: item, dirty: false, dialog: null }));

/** Makes an item visible and selected, whatever is currently filtered. */
export function reveal(item: Item) {
  leaveEditor(() =>
    useUi.setState({
      scope: item.trashedAt ? { kind: "trash" } : { kind: "all" },
      category: null,
      query: "",
      selectedId: item.id,
      dialog: null,
    }),
  );
}
