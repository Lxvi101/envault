import { useEffect } from "react";
import { SEARCH_INPUT_ID } from "@/components/TopBar";
import { closeDialog, leaveEditor, openDialog, select, useUi } from "@/stores/ui";
import { lock } from "@/stores/vault";
import { copyPrimary, startEditing, trash } from "./actions";
import { hasMod } from "./platform";
import { getVisible } from "./visible";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && Boolean(target.closest("input, textarea, select, [role=menu]"));

function move(step: number) {
  const { items, current } = getVisible();
  if (!current) return;
  const index = items.indexOf(current) + step;
  select(items[Math.max(0, Math.min(items.length - 1, index))].id);
}

/** Runs the action for a key press. Returns false if there is none. */
function handle(e: KeyboardEvent): boolean {
  const { dialog, editing } = useUi.getState();
  const key = e.key.toLowerCase();
  const { current } = getVisible();

  if (hasMod(e) && !e.altKey && !e.shiftKey) {
    if (key === "k" && dialog?.kind === "quickAccess") return closeDialog(), true;
    if (dialog) return false;
    switch (key) {
      case "k":
        return openDialog({ kind: "quickAccess" }), true;
      case "n":
        return openDialog({ kind: "newItem" }), true;
      case "i":
        return openDialog({ kind: "import" }), true;
      case ",":
        return openDialog({ kind: "settings" }), true;
      case "l":
        return leaveEditor(() => void lock()), true;
      case "f":
        return document.getElementById(SEARCH_INPUT_ID)?.focus(), true;
    }
    if (editing || isTyping(e.target) || !current || current.trashedAt) return false;
    if (key === "e") return void startEditing(current), true;
    if (key === "backspace") return void trash(current), true;
    // Leave ⌘C alone when text is selected.
    if (key === "c" && !getSelection()?.toString()) return void copyPrimary(current), true;
    return false;
  }

  if (dialog || editing || e.metaKey || e.ctrlKey || e.altKey) return false;
  const inSearch = (e.target as HTMLElement | null)?.id === SEARCH_INPUT_ID;
  if (isTyping(e.target) && !inSearch) return false;
  if (key === "arrowdown") return move(1), true;
  if (key === "arrowup") return move(-1), true;
  return false;
}

export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && handle(e)) e.preventDefault();
    };
    addEventListener("keydown", onKeyDown);
    return () => removeEventListener("keydown", onKeyDown);
  }, []);
}
