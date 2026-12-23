import type { ReactNode } from "react";
import icon from "@/assets/icon.png";
import { WindowControls } from "@/components/WindowControls";

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <header data-tauri-drag-region className="flex h-12 shrink-0 items-center justify-end px-2">
        <WindowControls />
      </header>
      <main data-tauri-drag-region className="flex flex-1 flex-col items-center justify-center px-6 pb-20 text-center">
        <img src={icon} alt="" width={88} height={88} draggable={false} />
        <h1 className="mt-4 text-xl font-semibold">{title}</h1>
        {children}
      </main>
    </div>
  );
}
