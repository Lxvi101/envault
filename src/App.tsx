import { useEffect } from "react";
import { AppShell } from "./components/AppShell";
import { IncompleteScreen } from "./components/auth/IncompleteScreen";
import { SetupScreen } from "./components/auth/SetupScreen";
import { UnlockScreen } from "./components/auth/UnlockScreen";
import { ConfirmDialog, DiscardDialog } from "./components/dialogs/ConfirmDialog";
import { ExportDialog } from "./components/dialogs/ExportDialog";
import { ImportDialog } from "./components/dialogs/ImportDialog";
import { NewItemDialog } from "./components/dialogs/NewItemDialog";
import { QuickAccess } from "./components/dialogs/QuickAccess";
import { SettingsDialog } from "./components/dialogs/SettingsDialog";
import { VaultDialog } from "./components/dialogs/VaultDialog";
import { Toaster } from "./components/ui/Toaster";
import { api } from "./lib/api";
import { useAutoLock } from "./lib/useAutoLock";
import { useShortcuts } from "./lib/useShortcuts";
import { attempt } from "./stores/toasts";
import { leaveEditor, openDialog, resetUi, useUi } from "./stores/ui";
import { bootstrap, refresh, useVault } from "./stores/vault";

function Dialogs() {
  const dialog = useUi((s) => s.dialog);
  switch (dialog?.kind) {
    case "newItem":
      return <NewItemDialog />;
    case "import":
      return <ImportDialog key={dialog.text} initialText={dialog.text} />;
    case "export":
      return <ExportDialog scope={dialog.scope} />;
    case "vault":
      return <VaultDialog vault={dialog.vault} />;
    case "settings":
      return <SettingsDialog />;
    case "quickAccess":
      return <QuickAccess />;
    case "discard":
      return <DiscardDialog proceed={dialog.proceed} />;
    case "confirm":
      return <ConfirmDialog {...dialog} />;
    default:
      return null;
  }
}

/** Everything that only makes sense while the vault is open. */
function Unlocked() {
  useShortcuts();
  useAutoLock();

  useEffect(() => {
    const unlisten = api.onVaultChanged(() => void attempt(refresh));
    return () => {
      void unlisten.then((stop) => stop());
      resetUi();
    };
  }, []);

  // Dropping a .env file anywhere imports it.
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const onDrop = async (e: DragEvent) => {
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      const text = await file.text();
      leaveEditor(() => openDialog({ kind: "import", text }));
    };
    addEventListener("dragover", onDragOver);
    addEventListener("drop", onDrop);
    return () => {
      removeEventListener("dragover", onDragOver);
      removeEventListener("drop", onDrop);
    };
  }, []);

  return (
    <>
      <AppShell />
      <Dialogs />
    </>
  );
}

function Screen() {
  const status = useVault((s) => s.status);
  switch (status) {
    case "loading":
      return null;
    case "new":
      return <SetupScreen />;
    case "legacy":
    case "locked":
      return <UnlockScreen upgrading={status === "legacy"} />;
    case "incomplete":
      return <IncompleteScreen />;
    case "unlocked":
      return <Unlocked />;
  }
}

export function App() {
  useEffect(() => {
    void attempt(() => bootstrap(true));
  }, []);
  return (
    <>
      <Screen />
      <Toaster />
    </>
  );
}
