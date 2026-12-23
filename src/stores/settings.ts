import { create } from "zustand";

export interface Settings {
  theme: "system" | "light" | "dark";
  /** Minutes of inactivity; 0 = never. */
  autoLockMinutes: number;
  /** 0 = never. */
  clearClipboardSeconds: number;
  sort: "title" | "updated";
}

const STORAGE_KEY = "envault:settings";
const DEFAULTS: Settings = { theme: "system", autoLockMinutes: 10, clearClipboardSeconds: 60, sort: "title" };

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export const useSettings = create<Settings>(load);

export function updateSettings(changes: Partial<Settings>) {
  useSettings.setState(changes);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(useSettings.getState()));
}

const prefersDark = matchMedia("(prefers-color-scheme: dark)");

function applyTheme() {
  const { theme } = useSettings.getState();
  document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && prefersDark.matches));
}

applyTheme();
prefersDark.addEventListener("change", applyTheme);
useSettings.subscribe(applyTheme);
