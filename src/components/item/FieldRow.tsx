import { Copy, Ellipsis, Eye, EyeOff, History } from "lucide-react";
import { useState } from "react";
import { copyField, copyText } from "@/lib/actions";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/items";
import { attempt } from "@/stores/toasts";
import type { Field, HistoryEntry, Item } from "@/types";
import { IconButton } from "../ui/Button";
import { useMenu, type MenuEntry } from "../ui/Menu";
import { SecretText } from "../ui/SecretText";

const DOTS = "••••••••••••";

export function FieldRow({ item, field }: { item: Item; field: Field }) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);

  const isHidden = field.value === null && revealed === null;
  const value = field.value ?? revealed ?? "";
  const isEmpty = field.value === "";

  const toggle = async () => {
    if (revealed !== null) setRevealed(null);
    else await attempt(async () => setRevealed(await api.revealField(item.id, field.id)));
  };
  const showHistory = () => attempt(async () => setHistory(await api.fieldHistory(item.id, field.id)));

  const { menu, openBelow, onContextMenu } = useMenu((): MenuEntry[] => [
    { label: "Copy value", icon: Copy, disabled: isEmpty, run: () => void copyField(item, field) },
    { label: "Copy name", run: () => void copyText(field.key, "the name") },
    ...(field.value === null
      ? [{ label: isHidden ? "Reveal" : "Hide", icon: isHidden ? Eye : EyeOff, run: () => void toggle() }]
      : []),
    ...(field.history.length
      ? [
          "separator" as const,
          {
            label: history ? "Hide previous values" : "Show previous values",
            icon: History,
            run: () => void (history ? setHistory(null) : showHistory()),
          },
        ]
      : []),
  ]);

  return (
    <li className="group border-b border-line last:border-b-0" onContextMenu={onContextMenu}>
      <div className="relative flex items-center hover:bg-accent/[0.06]">
        <button
          type="button"
          disabled={isEmpty}
          onClick={() => void copyField(item, field)}
          title={isEmpty ? undefined : "Click to copy"}
          aria-label={`Copy ${field.key}`}
          className="min-w-0 flex-1 px-4 py-2.5 text-left focus-visible:ring-inset"
        >
          <span className="block truncate font-mono text-2xs font-medium text-label">{field.key}</span>
          <span className={`mt-0.5 block font-mono text-sm ${isHidden ? "tracking-widest" : "max-h-40 overflow-y-auto whitespace-pre-wrap break-all"}`}>
            {isEmpty ? <span className="text-muted">Empty</span> : isHidden ? DOTS : field.secret ? <SecretText value={value} /> : value}
          </span>
          {field.note && <span className="mt-0.5 block whitespace-pre-wrap text-xs text-muted">{field.note}</span>}
        </button>
        <div className="flex shrink-0 items-center gap-0.5 pr-2.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          {field.value === null && (
            <IconButton label={isHidden ? `Reveal ${field.key}` : `Hide ${field.key}`} onClick={() => void toggle()}>
              {isHidden ? <Eye size={15} /> : <EyeOff size={15} />}
            </IconButton>
          )}
          <IconButton label="Copy" disabled={isEmpty} onClick={() => void copyField(item, field)}>
            <Copy size={14} />
          </IconButton>
          <IconButton label={`More for ${field.key}`} onClick={openBelow}>
            <Ellipsis size={15} />
          </IconButton>
        </div>
      </div>
      {history && (
        <ul className="border-t border-dashed border-line bg-ink/[0.025] px-4 py-2">
          {history.map((entry, i) => (
            <li key={i} className="flex items-center gap-3 py-1">
              <span className="selectable min-w-0 flex-1 truncate font-mono text-xs">{entry.value}</span>
              <span className="shrink-0 text-2xs text-muted">until {formatDate(entry.replacedAt)}</span>
              <IconButton label="Copy previous value" onClick={() => void copyText(entry.value ?? "", "the previous value", true)}>
                <Copy size={13} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {menu}
    </li>
  );
}
