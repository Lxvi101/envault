import { FileDown, SquarePen } from "lucide-react";
import { guessKeyName } from "@/providers";
import { newEnvironment, newField, newItem, newItemForService, SHARED } from "@/lib/items";
import { edit, openDialog, useUi } from "@/stores/ui";
import { useVault } from "@/stores/vault";
import { ServicePicker } from "../ServicePicker";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

/** New items go to the vault that is open, or else to the first one. */
export function currentVaultId(): string {
  const { scope } = useUi.getState();
  return scope.kind === "vault" ? scope.id : useVault.getState().vaults[0].id;
}

export function NewItemDialog() {
  const vaultId = currentVaultId();
  return (
    <Dialog
      title="New item"
      width="max-w-2xl"
      footer={
        <>
          <Button className="mr-auto" onClick={() => openDialog({ kind: "import" })}>
            <FileDown size={14} /> Import .env…
          </Button>
          <Button onClick={() => edit(newItem(vaultId, { category: "project", environments: [newEnvironment(SHARED, [newField()])] }))}>
            <SquarePen size={14} /> Start from scratch
          </Button>
        </>
      }
    >
      <div className="h-[380px]">
        <ServicePicker
          onPick={({ service, name, value }) =>
            edit(
              service
                ? newItemForService(vaultId, service, value)
                : newItem(vaultId, { title: name, environments: [newEnvironment(SHARED, [newField(guessKeyName(name))])] }),
            )
          }
        />
      </div>
    </Dialog>
  );
}
