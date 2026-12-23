import { Hash, LayoutGrid, Lock, Plus, Settings, Star, Trash2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { confirmEmptyTrash } from "@/lib/actions";
import { SHARED } from "@/lib/items";
import { isMac, shortcut } from "@/lib/platform";
import { attempt } from "@/stores/toasts";
import { leaveEditor, openDialog, setScope, useUi, type Scope } from "@/stores/ui";
import { deleteVault, lock, useVault } from "@/stores/vault";
import type { Vault } from "@/types";
import { IconButton } from "./ui/Button";
import { useMenu, type MenuEntry } from "./ui/Menu";
import { VaultBadge } from "./ui/VaultBadge";

const isSameScope = (a: Scope, b: Scope) => JSON.stringify(a) === JSON.stringify(b);

interface RowProps {
  scope: Scope;
  icon: ReactNode;
  label: string;
  count: number;
  entries?: () => MenuEntry[];
}

function Row({ scope, icon, label, count, entries }: RowProps) {
  const active = useUi((s) => isSameScope(s.scope, scope));
  const { menu, onContextMenu } = useMenu(entries ?? (() => []));
  return (
    <li>
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => setScope(scope)}
        onContextMenu={entries && onContextMenu}
        className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm transition-colors ${active ? "bg-ink/10 font-medium" : "hover:bg-ink/5"}`}
      >
        <span className="flex w-[18px] justify-center text-accent">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count > 0 && <span className="text-2xs tabular-nums text-muted">{count}</span>}
      </button>
      {menu}
    </li>
  );
}

const icon = (Icon: LucideIcon) => <Icon size={16} strokeWidth={2} />;

export function Sidebar() {
  const vaults = useVault((s) => s.vaults);
  const items = useVault((s) => s.items);
  const live = items.filter((item) => !item.trashedAt);
  const tags = [...new Set(live.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b));

  const vaultMenu = (vault: Vault) => (): MenuEntry[] => [
    { label: "Edit vault…", run: () => openDialog({ kind: "vault", vault }) },
    {
      label: "Export as .env…",
      run: () => openDialog({ kind: "export", scope: { vaultId: vault.id, itemId: null, environment: SHARED } }),
    },
    "separator",
    {
      label: "Delete vault",
      danger: true,
      disabled: vaults.length === 1,
      run: async () => {
        if (await attempt(() => deleteVault(vault.id))) setScope({ kind: "all" });
      },
    },
  ];

  return (
    <nav aria-label="Vaults and tags" className="flex h-full flex-col">
      <div data-tauri-drag-region className={`shrink-0 ${isMac ? "h-12" : "h-3"}`} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 pb-3">
        <ul className="space-y-0.5">
          <Row scope={{ kind: "all" }} icon={icon(LayoutGrid)} label="All Items" count={live.length} />
          <Row scope={{ kind: "favorites" }} icon={icon(Star)} label="Favorites" count={live.filter((i) => i.favorite).length} />
        </ul>

        <section>
          <div className="mb-1 flex items-center justify-between">
            <h2 className="section-title">Vaults</h2>
            <IconButton label="New vault" onClick={() => openDialog({ kind: "vault", vault: null })} className="h-6 w-6">
              <Plus size={14} />
            </IconButton>
          </div>
          <ul className="space-y-0.5">
            {vaults.map((vault) => (
              <Row
                key={vault.id}
                scope={{ kind: "vault", id: vault.id }}
                icon={<VaultBadge name={vault.name} color={vault.color} />}
                label={vault.name}
                count={live.filter((item) => item.vaultId === vault.id).length}
                entries={vaultMenu(vault)}
              />
            ))}
          </ul>
        </section>

        {tags.length > 0 && (
          <section>
            <h2 className="section-title mb-1">Tags</h2>
            <ul className="space-y-0.5">
              {tags.map((tag) => (
                <Row
                  key={tag}
                  scope={{ kind: "tag", tag }}
                  icon={icon(Hash)}
                  label={tag}
                  count={live.filter((item) => item.tags.includes(tag)).length}
                />
              ))}
            </ul>
          </section>
        )}

        <ul>
          <Row
            scope={{ kind: "trash" }}
            icon={icon(Trash2)}
            label="Trash"
            count={items.length - live.length}
            entries={() => [{ label: "Empty trash", danger: true, disabled: items.length === live.length, run: confirmEmptyTrash }]}
          />
        </ul>
      </div>

      <footer className="flex items-center gap-1 border-t border-line px-2.5 py-2">
        <button
          type="button"
          onClick={() => leaveEditor(() => void lock())}
          title={`Lock (${shortcut("L")})`}
          className="flex h-8 flex-1 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-ink/5"
        >
          <Lock size={15} className="text-muted" /> Lock
        </button>
        <IconButton label={`Settings (${shortcut(",")})`} onClick={() => openDialog({ kind: "settings" })} className="h-8 w-8">
          <Settings size={16} />
        </IconButton>
      </footer>
    </nav>
  );
}
