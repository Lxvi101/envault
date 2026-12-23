import { FileDown, Plus, ShieldAlert } from "lucide-react";
import { useVisible } from "@/lib/visible";
import { openDialog, useUi } from "@/stores/ui";
import { useVault } from "@/stores/vault";
import { ItemDetail } from "./item/ItemDetail";
import { ItemEditor } from "./item/ItemEditor";
import { ItemList } from "./ItemList";
import { Resizable } from "./Resizable";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { Button } from "./ui/Button";

function Detail() {
  const { current } = useVisible();
  const editing = useUi((s) => s.editing);
  if (editing) return <ItemEditor key={editing.id || "new"} original={editing} />;
  if (current) return <ItemDetail key={current.id} item={current} />;
  return <div className="flex h-full items-center justify-center text-sm text-muted">No item selected</div>;
}

function Welcome() {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <h1 className="text-xl font-semibold">Your vault is empty</h1>
      <p className="mt-1.5 max-w-sm text-sm text-muted">
        Import a .env file and EnVault sorts it by service, or add your first key by hand.
      </p>
      <div className="mt-5 flex gap-2">
        <Button variant="primary" onClick={() => openDialog({ kind: "import" })}>
          <FileDown size={15} /> Import .env
        </Button>
        <Button onClick={() => openDialog({ kind: "newItem" })}>
          <Plus size={15} /> New Item
        </Button>
      </div>
    </div>
  );
}

export function AppShell() {
  const isEmpty = useVault((s) => s.items.length === 0);
  const hasPlaintextPassword = useVault((s) => s.hasPlaintextPassword);
  const editing = useUi((s) => s.editing);

  return (
    <div className="flex h-full">
      <Resizable name="sidebar" initial={218} min={180} max={320} className="bg-sidebar">
        <Sidebar />
      </Resizable>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        {hasPlaintextPassword && (
          <div className="flex items-center gap-2.5 border-b border-line bg-danger/10 px-4 py-2 text-sm">
            <ShieldAlert size={16} className="shrink-0 text-danger" />
            <span className="mr-auto">EnVault 1 left your password unencrypted in your vault folder.</span>
            <Button onClick={() => openDialog({ kind: "settings" })}>Fix this…</Button>
          </div>
        )}
        <main className="flex min-h-0 flex-1">
          {isEmpty && !editing ? (
            <div className="flex-1">
              <Welcome />
            </div>
          ) : (
            <>
              <Resizable name="list" initial={290} min={220} max={460}>
                <ItemList />
              </Resizable>
              <div className="min-w-0 flex-1 bg-canvas">
                <Detail />
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
