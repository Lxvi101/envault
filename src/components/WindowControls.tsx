import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { isMac } from "@/lib/platform";

/** Windows and Linux windows have no frame of their own; macOS draws its traffic lights. */
export function WindowControls() {
  if (isMac) return null;
  const appWindow = getCurrentWindow();
  const controls = [
    { label: "Minimize", icon: Minus, run: () => appWindow.minimize() },
    { label: "Maximize", icon: Square, run: () => appWindow.toggleMaximize() },
    { label: "Close", icon: X, run: () => appWindow.close() },
  ];
  return (
    <div className="flex shrink-0 items-center">
      {controls.map(({ label, icon: Icon, run }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          onClick={run}
          className={`flex h-8 w-10 items-center justify-center rounded-md text-muted transition ${label === "Close" ? "hover:bg-[#d1242f] hover:text-white" : "hover:bg-ink/10"}`}
        >
          <Icon size={label === "Maximize" ? 12 : 15} />
        </button>
      ))}
    </div>
  );
}
