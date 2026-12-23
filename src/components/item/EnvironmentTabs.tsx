import type { ReactNode } from "react";
import { environmentLabel } from "@/lib/items";
import type { Environment } from "@/types";

interface EnvironmentTabsProps {
  environments: Environment[];
  selected: string;
  onSelect: (id: string) => void;
  /** Extra controls after the tabs. */
  children?: ReactNode;
}

export function EnvironmentTabs({ environments, selected, onSelect, children }: EnvironmentTabsProps) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center gap-1">
      <div role="tablist" aria-label="Environments" className="flex flex-wrap gap-0.5 rounded-lg bg-ink/[0.06] p-0.5">
        {environments.map((env) => (
          <button
            key={env.id}
            type="button"
            role="tab"
            aria-selected={env.id === selected}
            onClick={() => onSelect(env.id)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition ${env.id === selected ? "bg-raised text-ink shadow-sm ring-1 ring-black/5" : "text-muted hover:text-ink"}`}
          >
            {environmentLabel(env.name) || "Untitled"}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
