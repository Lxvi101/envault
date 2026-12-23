import type { LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type MenuEntry =
  | { label: string; icon?: LucideIcon; danger?: boolean; checked?: boolean; disabled?: boolean; run: () => void }
  | "separator";

interface Position {
  x: number;
  y: number;
}

function Menu({ entries, at, onClose }: { entries: MenuEntry[]; at: Position; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(at);

  useLayoutEffect(() => {
    const { width, height } = ref.current!.getBoundingClientRect();
    setPosition({
      x: Math.max(8, Math.min(at.x, innerWidth - width - 8)),
      y: Math.max(8, Math.min(at.y, innerHeight - height - 8)),
    });
  }, [at]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current!.focus();
    addEventListener("blur", onClose);
    addEventListener("resize", onClose);
    return () => {
      removeEventListener("blur", onClose);
      removeEventListener("resize", onClose);
      previous?.focus();
    };
  }, [onClose]);

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>("button:enabled")];
    const step = e.key === "ArrowDown" ? 1 : -1;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = current === -1 ? (step === 1 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const hasChecks = entries.some((entry) => entry !== "separator" && entry.checked !== undefined);

  return createPortal(
    <div
      className="fixed inset-0 z-50"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={ref}
        role="menu"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        style={{ left: position.x, top: position.y }}
        className="absolute max-h-[70vh] min-w-[190px] overflow-y-auto rounded-xl bg-raised p-1 shadow-popover outline-none focus-visible:ring-0"
      >
        {entries.map((entry, i) =>
          entry === "separator" ? (
            <div key={i} role="separator" className="mx-2 my-1 h-px bg-line" />
          ) : (
            <button
              key={i}
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              onClick={() => {
                onClose();
                entry.run();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none hover:bg-accent hover:text-white focus-visible:bg-accent focus-visible:text-white focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-40 ${entry.danger ? "text-danger" : ""}`}
            >
              {hasChecks && <span className="w-3 text-center">{entry.checked ? "✓" : ""}</span>}
              {entry.icon && <entry.icon size={15} className="shrink-0" />}
              <span className="truncate">{entry.label}</span>
            </button>
          ),
        )}
      </div>
    </div>,
    document.querySelector("dialog[open]") ?? document.body,
  );
}

/**
 * Gives a component a menu: spread `onContextMenu` on what can be right-clicked, call `openBelow`
 * from a button, and render `menu` anywhere.
 */
export function useMenu(entries: () => MenuEntry[]): {
  menu: ReactNode;
  openBelow: (e: MouseEvent<HTMLElement>) => void;
  onContextMenu: (e: MouseEvent) => void;
} {
  const [open, setOpen] = useState<{ at: Position; entries: MenuEntry[] } | null>(null);
  const close = useRef(() => setOpen(null)).current;
  return {
    menu: open && <Menu entries={open.entries} at={open.at} onClose={close} />,
    openBelow: (e) => {
      const { left, bottom } = e.currentTarget.getBoundingClientRect();
      setOpen({ at: { x: left, y: bottom + 4 }, entries: entries() });
    },
    onContextMenu: (e) => {
      e.preventDefault();
      setOpen({ at: { x: e.clientX, y: e.clientY }, entries: entries() });
    },
  };
}
