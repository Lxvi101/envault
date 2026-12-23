import { Search } from "lucide-react";
import { useMemo, useState, type KeyboardEvent } from "react";
import { copyField } from "@/lib/actions";
import { matchesQuery, primaryField } from "@/lib/items";
import { hasMod, shortcut } from "@/lib/platform";
import { closeDialog, reveal } from "@/stores/ui";
import { useVault } from "@/stores/vault";
import type { Field, Item } from "@/types";
import { Dialog } from "../ui/Dialog";
import { ItemIcon } from "../ui/ServiceIcon";

const LIMIT = 30;

/** The variable the query names, or else the item's main secret. */
function fieldToCopy(item: Item, query: string): Field | undefined {
  const term = query.trim().toLowerCase();
  const named = term && item.environments.flatMap((env) => env.fields).find((f) => f.key.toLowerCase().includes(term) && f.value !== "");
  return named || primaryField(item);
}

export function QuickAccess() {
  const items = useVault((s) => s.items);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const rank = (item: Item) => (term && item.title.toLowerCase().startsWith(term) ? 0 : 1);
    return items
      .filter((item) => !item.trashedAt && matchesQuery(item, query))
      .sort((a, b) => rank(a) - rank(b) || Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title))
      .slice(0, LIMIT)
      .map((item) => ({ item, field: fieldToCopy(item, query) }));
  }, [items, query]);

  const copy = ({ item, field }: (typeof results)[number]) => {
    if (!field) return;
    closeDialog();
    void copyField(item, field);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const current = results[active];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + results.length) % Math.max(1, results.length));
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      if (hasMod(e)) reveal(current.item);
      else copy(current);
    }
  };

  return (
    <Dialog title="Quick access" bare width="max-w-xl">
      <label className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} className="text-muted" />
        <input
          data-autofocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Copy a secret…"
          aria-label="Quick access"
          spellCheck={false}
          className="h-14 flex-1 bg-transparent text-lg outline-none focus-visible:ring-0"
        />
      </label>
      <ul className="max-h-[340px] min-h-[120px] overflow-y-auto p-2">
        {results.map(({ item, field }, i) => (
          <li key={item.id}>
            <button
              type="button"
              tabIndex={-1}
              ref={(el) => {
                if (i === active) el?.scrollIntoView({ block: "nearest" });
              }}
              onMouseMove={() => setActive(i)}
              onClick={() => copy({ item, field })}
              className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left ${i === active ? "bg-accent text-white" : ""}`}
            >
              <ItemIcon item={item} size={30} />
              <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
              <span className={`max-w-[50%] truncate font-mono text-2xs ${i === active ? "text-white/80" : "text-muted"}`}>
                {field?.key ?? "Empty"}
              </span>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="py-10 text-center text-sm text-muted">Nothing found</li>}
      </ul>
      <p className="flex gap-4 border-t border-line px-4 py-2 text-2xs text-muted">
        <span>↵ Copy</span>
        <span>{shortcut("↵")} Open item</span>
      </p>
    </Dialog>
  );
}
