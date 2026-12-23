import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { errorMessage } from "@/stores/toasts";
import { createVault, useVault } from "@/stores/vault";
import { AuthLayout } from "./AuthLayout";

const MIN_LENGTH = 8;

export function SetupScreen() {
  const folder = useVault((s) => s.folder);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirmation) return setError("The passwords don't match");
    setBusy(true);
    try {
      await createVault(password);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome to EnVault">
      <p className="mt-2 max-w-sm text-sm text-muted">
        Choose a password for your vault. Nobody can reset it for you, so make it one you will remember.
      </p>
      <form onSubmit={submit} className="mt-6 w-full max-w-xs space-y-2.5 text-left">
        <PasswordInput autoFocus value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Password" />
        <PasswordInput
          value={confirmation}
          onChange={(e) => {
            setConfirmation(e.target.value);
            setError("");
          }}
          placeholder="Repeat password"
          aria-label="Repeat password"
        />
        <p role="alert" className={`min-h-[18px] text-sm ${error ? "text-danger" : "text-muted"}`}>
          {error || (password.length < MIN_LENGTH ? `At least ${MIN_LENGTH} characters` : "")}
        </p>
        <Button type="submit" variant="primary" disabled={busy || password.length < MIN_LENGTH || !confirmation} className="h-10 w-full">
          Create vault
        </Button>
      </form>
      <p className="selectable mt-6 max-w-md break-all text-2xs text-muted">{folder}</p>
    </AuthLayout>
  );
}
