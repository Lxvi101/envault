import { ArrowDownUp, ChevronDown, Copy, Download, Files, Pencil, RotateCcw, Star, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { CATEGORIES, type Category } from "@/providers";
import { confirmDelete, confirmEmptyTrash, copyPrimary, duplicate, exportItem, startEditing, trash } from "@/lib/actions";
import { categoryOf, subtitleOf } from "@/lib/items";
import { inScope, useVisible } from "@/lib/visible";
import { updateSettings, useSettings } from "@/stores/settings";
import { attempt } from "@/stores/toasts";
import { openDialog, select, useUi } from "@/stores/ui";
import { moveItem, setFavorite, setTrashed, useVault } from "@/stores/vault";
import type { Item } from "@/types";
import { Button, IconButton } from "./ui/Button";
import { useMenu, type MenuEntry } from "./ui/Menu";
import { ItemIcon } from "./ui/ServiceIcon";

export function itemMenu(item: Item): MenuEntry[] {
  if (item.trashedAt) {
    return [
      { label: "Restore", icon: RotateCcw, run: () => void attempt(() => setTrashed(item.id, false)) },
      { label: "Delete forever…", icon: Trash2, danger: true, run: () => confirmDelete(item) },
    ];
  }
  const otherVaults = useVault.getState().vaults.filter((vault) => vault.id !== item.vaultId);
  return [
    { label: "Copy secret", icon: Copy, run: () => void copyPrimary(item) },
    { label: "Edit", icon: Pencil, run: () => void startEditing(item) },
    {
      label: item.favorite ? "Remove from Favorites" : "Add to Favorites",
      icon: Star,
      run: () => void attempt(() => setFavorite(item.id, !item.favorite)),
    },
    { label: "Duplicate", icon: Files, run: () => void duplicate(item) },
    { label: "Export as .env…", icon: Download, run: () => exportItem(item) },
    ...(otherVaults.length ? (["separator"] as const) : []),
    ...otherVaults.map((vault) => ({ label: `Move to ${vault.name}`, run: () => void attempt(() => moveItem(item.id, vault.id)) })),
    "separator",
    { label: "Move to trash", icon: Trash2, danger: true, run: () => void trash(item) },
  ];
}

function ItemRow({ item, active }: { item: Item; active: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const { menu, onContextMenu } = useMenu(() => itemMenu(item));

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <li>
      <button
        ref={ref}
        type="button"
        aria-current={active || undefined}
        onClick={() => select(item.id)}
        onDoubleClick={() => !item.trashedAt && void startEditing(item)}
        onContextMenu={(e) => {
          select(item.id);
          onContextMenu(e);
        }}
        className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${active ? "bg-accent text-white" : "hover:bg-ink/5"}`}
      >
        <ItemIcon item={item} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-medium">{item.title}</span>
            {item.favorite && <Star size={11} className={`shrink-0 fill-current ${active ? "" : "text-[#f0a92b]"}`} />}
          </span>
          <span className={`block truncate text-xs ${active ? "text-white/80" : "text-muted"}`}>{subtitleOf(item)}</span>
        </span>
      </button>
      {menu}
    </li>
  );
}

function EmptyList() {
  const { query, category, scope } = useUi();
  const isFiltered = query || category;
  if (isFiltered) {
    return (
      <div className="px-6 py-14 text-center text-sm text-muted">
        <p>No items match.</p>
        <Button className="mt-3" onClick={() => useUi.setState({ query: "", category: null })}>
          Clear filters
        </Button>
      </div>
    );
  }
  const text = { all: "", favorites: "Star an item to find it here.", vault: "This vault is empty.", tag: "", trash: "The trash is empty." };
  return <p className="px-6 py-14 text-center text-sm text-muted">{text[scope.kind]}</p>;
}

export function ItemList() {
  const { groups, items, current } = useVisible();
  const { scope, category, editing } = useUi();
  const all = useVault((s) => s.items);
  const unreadable = useVault((s) => s.unreadable);
  const sort = useSettings((s) => s.sort);

  const present = new Set(all.filter((item) => inScope(item, scope)).map(categoryOf));
  const categoryMenu = useMenu(() => [
    { label: "All Categories", checked: !category, run: () => useUi.setState({ category: null }) },
    "separator",
    ...(Object.keys(CATEGORIES) as Category[])
      .filter((id) => present.has(id))
      .map((id) => ({ label: CATEGORIES[id], checked: category === id, run: () => useUi.setState({ category: id }) })),
  ]);
  const sortMenu = useMenu(() => [
    { label: "Title", checked: sort === "title", run: () => updateSettings({ sort: "title" }) },
    { label: "Last edited", checked: sort === "updated", run: () => updateSettings({ sort: "updated" }) },
  ]);

  // While a new item is being created, nothing in the list is current.
  const currentId = editing ? editing.id : current?.id;

  return (
    <section aria-label="Items" className="flex h-full flex-col bg-list">
      <header className="flex h-10 shrink-0 items-center justify-between pl-3 pr-2">
        <button type="button" onClick={categoryMenu.openBelow} className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-sm font-medium hover:bg-ink/5">
          <span className="truncate">{category ? CATEGORIES[category] : "All Categories"}</span>
          <ChevronDown size={14} className="shrink-0 text-muted" />
        </button>
        {scope.kind === "trash" && items.length > 0 ? (
          <Button variant="ghost" onClick={confirmEmptyTrash} className="h-7 px-2">
            Empty
          </Button>
        ) : (
          <IconButton label="Sort by" onClick={sortMenu.openBelow}>
            <ArrowDownUp size={14} />
          </IconButton>
        )}
        {categoryMenu.menu}
        {sortMenu.menu}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {items.length === 0 && <EmptyList />}
        {groups.map((group) => (
          <section key={group.label}>
            <h3 className="px-2.5 pb-1 pt-2.5 text-2xs font-semibold text-muted">{group.label}</h3>
            <ul>
              {group.items.map((item) => (
                <ItemRow key={item.id} item={item} active={item.id === currentId} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {unreadable > 0 && (
        <button
          type="button"
          onClick={() => openDialog({ kind: "settings" })}
          className="flex items-start gap-2 border-t border-line px-3 py-2 text-left text-xs text-warning hover:bg-ink/5"
        >
          <TriangleAlert size={14} className="mt-px shrink-0" />
          {unreadable === 1 ? "1 file" : `${unreadable} files`} in your vault folder can't be read. If your sync service is
          still downloading, this will resolve itself.
        </button>
      )}
    </section>
  );
}
