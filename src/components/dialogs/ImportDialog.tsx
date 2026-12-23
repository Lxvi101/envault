import { FolderOpen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { findService, groupByService, type EnvEntry, type EnvGroup } from "@/providers";
import { api } from "@/lib/api";
import { environmentLabel, mergeEntries, newItem, newItemForService, newEnvironment, sameEnvironment, SHARED } from "@/lib/items";
import { attempt, toast } from "@/stores/toasts";
import { closeDialog, setScope } from "@/stores/ui";
import { saveItem, useVault } from "@/stores/vault";
import type { Item } from "@/types";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ServiceIcon } from "../ui/ServiceIcon";
import { currentVaultId } from "./NewItemDialog";

const NEW_ENVIRONMENTS = [SHARED, "production", "staging", "development"];

interface Plan extends EnvGroup {
  title: string;
  /** The item these variables will be added to, if there already is one for the service. */
  target?: Item;
}

export function ImportDialog({ initialText = "" }: { initialText?: string }) {
  const vaults = useVault((s) => s.vaults);
  const items = useVault((s) => s.items);
  const [text, setText] = useState(initialText);
  const [entries, setEntries] = useState<EnvEntry[]>([]);
  const [vaultId, setVaultId] = useState(currentVaultId);
  const [environment, setEnvironment] = useState(SHARED);
  const [split, setSplit] = useState(true);
  const [appTitle, setAppTitle] = useState("App settings");
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void attempt(async () => {
      const parsed = await api.parseEnv(text);
      if (current) setEntries(parsed);
    });
    return () => {
      current = false;
    };
  }, [text]);

  const environments = useMemo(() => {
    const names = [...NEW_ENVIRONMENTS, ...items.flatMap((item) => item.environments.map((env) => env.name))];
    return names.filter((name, i) => names.findIndex((other) => sameEnvironment(other, name)) === i);
  }, [items]);

  const plans = useMemo((): Plan[] => {
    const candidates = items.filter((item) => item.vaultId === vaultId && !item.trashedAt);
    const groups = split ? groupByService(entries) : entries.length ? [{ entries }] : [];
    return groups.map(({ service, entries }) => ({
      service,
      entries,
      title: service?.name ?? appTitle,
      target: candidates.find((item) =>
        service ? findService(item.provider)?.id === service.id : !item.provider && item.title.toLowerCase() === appTitle.trim().toLowerCase(),
      ),
    }));
  }, [entries, items, vaultId, split, appTitle]);

  const idOf = (plan: Plan) => plan.service?.id ?? "";
  const chosen = plans.filter((plan) => !skipped.has(idOf(plan)));
  const count = chosen.reduce((sum, plan) => sum + plan.entries.length, 0);

  const save = async () => {
    setBusy(true);
    const done = await attempt(async () => {
      for (const { service, title, target, entries } of chosen) {
        const base = target ?? {
          ...(service ? newItemForService(vaultId, service) : newItem(vaultId, { title, category: "project" })),
          environments: [newEnvironment(environment)],
        };
        await saveItem(mergeEntries(base, environment, entries));
      }
    });
    setBusy(false);
    if (!done) return;
    closeDialog();
    setScope({ kind: "vault", id: vaultId });
    toast(`Imported ${count === 1 ? "1 variable" : `${count} variables`}`);
  };

  return (
    <Dialog
      title="Import .env"
      width="max-w-2xl"
      onSubmit={() => count > 0 && !busy && void save()}
      footer={
        <>
          <Button
            className="mr-auto"
            onClick={() =>
              void attempt(async () => {
                const picked = await api.pickEnvFile();
                if (picked !== null) setText(picked);
              })
            }
          >
            <FolderOpen size={14} /> Choose file…
          </Button>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={count === 0 || busy}>
            {count ? `Import ${count === 1 ? "1 variable" : `${count} variables`}` : "Import"}
          </Button>
        </>
      }
    >
      <textarea
        data-autofocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={entries.length ? 5 : 11}
        wrap="off"
        spellCheck={false}
        aria-label="Contents of the .env file"
        placeholder={"Paste the contents of a .env file, or drop one on the window.\n\nFAL_KEY=…\nSENDGRID_API_KEY=…"}
        className="input resize-none font-mono text-xs leading-5"
      />

      {text.trim() && entries.length === 0 && <p className="mt-2 text-sm text-muted">No variables found. Each line should look like NAME=value.</p>}

      {plans.length > 0 && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Vault</span>
              <select value={vaultId} onChange={(e) => setVaultId(e.target.value)} className="input">
                {vaults.map((vault) => (
                  <option key={vault.id} value={vault.id}>
                    {vault.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Environment</span>
              <select value={environment} onChange={(e) => setEnvironment(e.target.value)} className="input">
                {environments.map((name) => (
                  <option key={name} value={name}>
                    {environmentLabel(name)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} className="h-4 w-4 accent-accent" />
            Create one item per service
          </label>

          <ul className="mt-3 overflow-hidden rounded-xl border border-line">
            {plans.map((plan) => {
              const id = idOf(plan);
              return (
                <li key={id} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
                  <input
                    type="checkbox"
                    aria-label={`Import ${plan.title}`}
                    checked={!skipped.has(id)}
                    onChange={() => {
                      const next = new Set(skipped);
                      if (!next.delete(id)) next.add(id);
                      setSkipped(next);
                    }}
                    className="h-4 w-4 accent-accent"
                  />
                  <ServiceIcon name={plan.title} service={plan.service} size={30} />
                  <div className="min-w-0 flex-1">
                    {plan.service ? (
                      <p className="truncate text-sm font-medium">{plan.title}</p>
                    ) : (
                      <input
                        value={appTitle}
                        onChange={(e) => setAppTitle(e.target.value)}
                        aria-label="Title for the remaining variables"
                        className="w-full rounded border-b border-dashed border-line bg-transparent text-sm font-medium outline-none focus:border-accent focus-visible:ring-0"
                      />
                    )}
                    <p className="truncate font-mono text-2xs text-muted">{plan.entries.map((e) => e.key).join(", ")}</p>
                  </div>
                  <span className="shrink-0 text-2xs text-muted">{plan.target ? `Adds to “${plan.target.title}”` : "New item"}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Dialog>
  );
}
