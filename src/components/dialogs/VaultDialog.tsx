import { useState } from "react";
import { VAULT_COLORS } from "@/lib/colors";
import { attempt } from "@/stores/toasts";
import { closeDialog, setScope } from "@/stores/ui";
import { saveVault } from "@/stores/vault";
import type { Vault } from "@/types";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { VaultBadge } from "../ui/VaultBadge";

export function VaultDialog({ vault }: { vault: Vault | null }) {
  const [name, setName] = useState(vault?.name ?? "");
  const [color, setColor] = useState(vault?.color || "blue");

  const save = () =>
    attempt(async () => {
      const base = vault ?? { id: "", icon: "", createdAt: new Date().toISOString() };
      const saved = await saveVault({ ...base, name, color });
      closeDialog();
      if (!vault) setScope({ kind: "vault", id: saved.id });
    });

  return (
    <Dialog
      title={vault ? "Edit vault" : "New vault"}
      onSubmit={() => name.trim() && void save()}
      footer={
        <>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            {vault ? "Save" : "Create"}
          </Button>
        </>
      }
    >
      <div className="flex items-center gap-3">
        <VaultBadge name={name} color={color} size={40} />
        <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, for example your app's" aria-label="Name" className="input" />
      </div>
      <div role="radiogroup" aria-label="Color" className="mt-4 flex gap-2">
        {Object.entries(VAULT_COLORS).map(([id, hex]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={color === id}
            aria-label={id}
            onClick={() => setColor(id)}
            style={{ background: hex }}
            className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-canvas ${color === id ? "ring-2 ring-ink/60" : ""}`}
          />
        ))}
      </div>
    </Dialog>
  );
}
