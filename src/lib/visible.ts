import { useMemo } from "react";
import type { Category } from "@/providers";
import { useSettings, type Settings } from "@/stores/settings";
import { useUi, type Scope } from "@/stores/ui";
import { useVault } from "@/stores/vault";
import type { Item } from "@/types";
import { categoryOf, matchesQuery } from "./items";

export function inScope(item: Item, scope: Scope): boolean {
  if (scope.kind === "trash") return item.trashedAt !== null;
  if (item.trashedAt !== null) return false;
  switch (scope.kind) {
    case "all":
      return true;
    case "favorites":
      return item.favorite;
    case "vault":
      return item.vaultId === scope.id;
    case "tag":
      return item.tags.includes(scope.tag);
  }
}

export interface Group {
  label: string;
  items: Item[];
}

const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

function groupLabel(item: Item, sort: Settings["sort"]): string {
  if (sort === "updated") return monthFormat.format(new Date(item.updatedAt));
  const initial = item.title.charAt(0).toUpperCase();
  return /\p{L}/u.test(initial) ? initial : "#";
}

export function groupItems(items: Item[], scope: Scope, category: Category | null, query: string, sort: Settings["sort"]): Group[] {
  const visible = items
    .filter((item) => inScope(item, scope) && (!category || categoryOf(item) === category) && matchesQuery(item, query))
    .sort((a, b) =>
      sort === "updated"
        ? b.updatedAt.localeCompare(a.updatedAt)
        : a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }) || a.id.localeCompare(b.id),
    );
  const groups: Group[] = [];
  for (const item of visible) {
    const label = groupLabel(item, sort);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

const pick = (groups: Group[], selectedId: string | null) => {
  const items = groups.flatMap((group) => group.items);
  return { groups, items, current: items.find((item) => item.id === selectedId) ?? items[0] };
};

/** The items the list shows, and the one the detail pane does: the selected one, or the first. */
export function getVisible() {
  const { scope, category, query, selectedId } = useUi.getState();
  return pick(groupItems(useVault.getState().items, scope, category, query, useSettings.getState().sort), selectedId);
}

export function useVisible() {
  const items = useVault((s) => s.items);
  const { scope, category, query, selectedId } = useUi();
  const sort = useSettings((s) => s.sort);
  const groups = useMemo(() => groupItems(items, scope, category, query, sort), [items, scope, category, query, sort]);
  return useMemo(() => pick(groups, selectedId), [groups, selectedId]);
}
