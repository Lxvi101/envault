import { Button } from "@/components/ui/Button";
import { attempt } from "@/stores/toasts";
import { bootstrap, useVault } from "@/stores/vault";
import { AuthLayout } from "./AuthLayout";

export function IncompleteScreen() {
  const folder = useVault((s) => s.folder);
  return (
    <AuthLayout title="Your vault is still syncing">
      <p className="mt-2 max-w-sm text-sm text-muted">
        There are items in your vault folder, but the file needed to unlock them hasn't arrived yet. Wait for your
        sync service to finish, then try again.
      </p>
      <p className="selectable mt-3 max-w-md break-all text-2xs text-muted">{folder}</p>
      <Button variant="primary" className="mt-6" onClick={() => attempt(() => bootstrap(true))}>
        Try again
      </Button>
    </AuthLayout>
  );
}
