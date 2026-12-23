import { useState } from "react";
import { attempt } from "@/stores/toasts";
import { closeDialog } from "@/stores/ui";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

interface ConfirmDialogProps {
  title: string;
  message: string;
  action: string;
  run: () => Promise<unknown>;
}

export function ConfirmDialog({ title, message, action, run }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    await attempt(run);
    closeDialog();
  };
  return (
    <Dialog
      title={title}
      width="max-w-sm"
      footer={
        <>
          <Button data-autofocus onClick={closeDialog}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void confirm()}>
            {action}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">{message}</p>
    </Dialog>
  );
}

export function DiscardDialog({ proceed }: { proceed: () => void }) {
  return (
    <Dialog
      title="Discard your changes?"
      width="max-w-sm"
      footer={
        <>
          <Button data-autofocus onClick={closeDialog}>
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              closeDialog();
              proceed();
            }}
          >
            Discard
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">What you changed in this item hasn't been saved.</p>
    </Dialog>
  );
}
