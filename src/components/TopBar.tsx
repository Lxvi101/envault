import { ChevronDown, FileDown, Plus, Search, X } from "lucide-react";
import { shortcut } from "@/lib/platform";
import { openDialog, useUi } from "@/stores/ui";
import { Button, IconButton } from "./ui/Button";
import { useMenu } from "./ui/Menu";
import { WindowControls } from "./WindowControls";

export const SEARCH_INPUT_ID = "search";

export function TopBar() {
  const query = useUi((s) => s.query);
  const setQuery = (query: string) => useUi.setState({ query });
  const { menu, openBelow } = useMenu(() => [
    { label: "New item…", icon: Plus, run: () => openDialog({ kind: "newItem" }) },
    { label: "Import .env…", icon: FileDown, run: () => openDialog({ kind: "import" }) },
  ]);

  return (
    <header data-tauri-drag-region className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-list px-3">
      <label className="relative mx-auto flex w-full max-w-xl items-center">
        <Search size={15} className="pointer-events-none absolute left-2.5 text-muted" />
        <input
          id={SEARCH_INPUT_ID}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            setQuery("");
            e.currentTarget.blur();
          }}
          placeholder="Search in all items"
          aria-label="Search"
          spellCheck={false}
          className="input h-8 py-0 pl-8 pr-8 text-sm"
        />
        {query ? (
          <IconButton label="Clear search" onClick={() => setQuery("")} className="absolute right-1 h-6 w-6">
            <X size={14} />
          </IconButton>
        ) : (
          <kbd className="pointer-events-none absolute right-2.5 font-sans text-2xs text-muted">{shortcut("F")}</kbd>
        )}
      </label>
      <div className="flex">
        <Button
          variant="primary"
          onClick={() => openDialog({ kind: "newItem" })}
          title={`New item (${shortcut("N")})`}
          className="rounded-r-none pr-2.5"
        >
          <Plus size={16} /> New Item
        </Button>
        <Button variant="primary" aria-label="More ways to add items" onClick={openBelow} className="rounded-l-none border-l border-white/25 px-1.5">
          <ChevronDown size={14} />
        </Button>
        {menu}
      </div>
      <WindowControls />
    </header>
  );
}
