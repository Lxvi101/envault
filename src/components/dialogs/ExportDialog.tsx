import { Copy, Download, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { environmentLabel, sameEnvironment, SHARED } from "@/lib/items";
import { useSettings } from "@/stores/settings";
import { attempt, toast } from "@/stores/toasts";
import { closeDialog } from "@/stores/ui";
import { useVault } from "@/stores/vault";
import type { ExportScope } from "@/types";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

export function ExportDialog({ scope: initial }: { scope: ExportScope }) {
  const vault = useVault((s) => s.vaults.find((v) => v.id === initial.vaultId));
  const items = useVault((s) => s.items);
  const clearAfter = useSettings((s) => s.clearClipboardSeconds);
  const [environment, setEnvironment] = useState(initial.environment);
  const [summary, setSummary] = useState<{ count: number; conflicts: string[] } | null>(null);

  const { vaultId, itemId } = initial;
  useEffect(() => {
    let current = true;
    void attempt(async () => {
      const summary = await api.exportEnv({ vaultId, itemId, environment });
      if (current) setSummary(summary);
    });
    return () => {
      current = false;
    };
  }, [vaultId, itemId, environment]);

  const scope: ExportScope = { vaultId, itemId, environment };
  const included = items.filter((item) => (itemId ? item.id === itemId : item.vaultId === vaultId && !item.trashedAt));
  const names = [SHARED, ...included.flatMap((item) => item.environments.map((env) => env.name))];
  const environments = names.filter((name, i) => names.findIndex((other) => sameEnvironment(other, name)) === i);
  const isEmpty = !summary?.count;

  const copy = async () => {
    let count = 0;
    if (await attempt(async () => (count = await api.copyEnv(scope, clearAfter)))) {
      closeDialog();
      toast(`Copied ${count === 1 ? "1 variable" : `${count} variables`}`);
    }
  };
  const save = async () => {
    let path: string | null = null;
    if ((await attempt(async () => (path = await api.saveEnvFile(scope)))) && path) {
      closeDialog();
      toast(`Saved to ${path}`);
    }
  };

  return (
    <Dialog
      title={`Export ${itemId ? (included[0]?.title ?? "item") : (vault?.name ?? "vault")}`}
      onSubmit={() => !isEmpty && void copy()}
      footer={
        <>
          <Button disabled={isEmpty} onClick={() => void save()}>
            <Download size={14} /> Save file…
          </Button>
          <Button type="submit" variant="primary" disabled={isEmpty} data-autofocus>
            <Copy size={14} /> Copy as .env
          </Button>
        </>
      }
    >
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted">Environment</span>
        <select value={environments.find((name) => sameEnvironment(name, environment)) ?? SHARED} onChange={(e) => setEnvironment(e.target.value)} className="input">
          {environments.map((name) => (
            <option key={name} value={name}>
              {name === SHARED ? "Shared variables only" : environmentLabel(name)}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-3 text-sm text-muted">
        {summary && (isEmpty ? "There are no variables to export here." : `${summary.count === 1 ? "1 variable" : `${summary.count} variables`}. Exported values are not encrypted.`)}
      </p>
      {summary && summary.conflicts.length > 0 && (
        <p className="mt-3 flex gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-words">
            Several items set {summary.conflicts.join(", ")} to different values. Only the last one in the file takes effect.
          </span>
        </p>
      )}
    </Dialog>
  );
}
