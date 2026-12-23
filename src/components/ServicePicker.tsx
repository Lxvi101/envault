import { Search, Sparkles } from "lucide-react";
import { useDeferredValue, useMemo, useState, type KeyboardEvent } from "react";
import { CATEGORIES, detectByValue, POPULAR, searchServices, type Service } from "@/providers";
import { ServiceIcon } from "./ui/ServiceIcon";

export interface PickedService {
  /** Undefined for a service we have never heard of. */
  service?: Service;
  name: string;
  /** Set when the user pasted a key instead of a name. */
  value?: string;
}

const COLUMNS = 3;

export function ServicePicker({ onPick }: { onPick: (picked: PickedService) => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(query.trim());

  const options = useMemo((): (PickedService & { hint: string })[] => {
    const recognized = detectByValue(deferred);
    if (recognized) return [{ service: recognized, name: recognized.name, value: deferred, hint: "Recognized from the key" }];

    const services = deferred ? searchServices(deferred) : POPULAR;
    const found = services.map((service) => ({
      service,
      name: service.name,
      hint: service.curated ? CATEGORIES[service.category] : service.fields[0],
    }));
    const isKnown = services.some((service) => service.name.toLowerCase() === deferred.toLowerCase());
    return deferred && !isKnown ? [...found, { name: deferred, hint: "Create without a logo" }] : found;
  }, [deferred]);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key];
    // Left and right belong to the text cursor until the user has moved into the grid.
    if (step && (Math.abs(step) > 1 || active > 0)) {
      e.preventDefault();
      setActive((current) => Math.max(0, Math.min(options.length - 1, current + step)));
    }
    if (e.key === "Enter" && options[active]) {
      e.preventDefault();
      onPick(options[active]);
    }
  };

  return (
    <div>
      <label className="relative flex items-center">
        <Search size={16} className="pointer-events-none absolute left-3 text-muted" />
        <input
          data-autofocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search for a service, or paste an API key"
          aria-label="Search for a service, or paste an API key"
          spellCheck={false}
          autoComplete="off"
          className="input h-10 pl-9"
        />
      </label>
      <h3 className="section-title mb-1.5 mt-4 px-0">{deferred ? "Results" : "Popular"}</h3>
      <ul className="grid grid-cols-3 gap-1.5">
        {options.map((option, i) => (
          <li key={option.service?.id ?? "custom"}>
            <button
              type="button"
              onClick={() => onPick(option)}
              onMouseMove={() => setActive(i)}
              ref={(el) => {
                if (i === active) el?.scrollIntoView({ block: "nearest" });
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-colors ${i === active ? "border-accent bg-accent/10" : "border-line"}`}
            >
              <ServiceIcon name={option.name} service={option.service} size={32} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{option.name}</span>
                <span className="flex items-center gap-1 text-2xs text-muted">
                  {option.value && <Sparkles size={11} className="shrink-0 text-accent" />}
                  <span className="truncate">{option.hint}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
