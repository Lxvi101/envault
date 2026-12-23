import { type } from "@tauri-apps/plugin-os";

export const isMac = type() === "macos";

/** `⌘K` on a Mac, `Ctrl+K` elsewhere. */
export const shortcut = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`);

/** Whether the platform's main modifier (⌘ or Ctrl) is held. */
export const hasMod = (e: KeyboardEvent | React.KeyboardEvent) => (isMac ? e.metaKey : e.ctrlKey);
