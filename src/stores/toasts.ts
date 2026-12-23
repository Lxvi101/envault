import { create } from "zustand";

export interface Toast {
  id: number;
  message: string;
  kind: "info" | "error";
  action?: { label: string; run: () => void };
}

let nextId = 0;

/** Only the latest one is shown, so an error is gone once the next attempt has worked. */
export const useToast = create<{ toast: Toast | null }>(() => ({ toast: null }));

export const dismissToast = () => useToast.setState({ toast: null });

export function toast(message: string, options: Partial<Pick<Toast, "kind" | "action">> = {}) {
  const entry: Toast = { id: nextId++, message, kind: "info", ...options };
  useToast.setState({ toast: entry });
  setTimeout(() => {
    if (useToast.getState().toast === entry) dismissToast();
  }, entry.kind === "error" || entry.action ? 7000 : 2500);
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs an action and shows its error, if any. Resolves to whether it succeeded. */
export async function attempt(action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (e) {
    toast(errorMessage(e), { kind: "error" });
    return false;
  }
}
