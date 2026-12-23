import { ArrowRight, LoaderCircle } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/stores/toasts";
import { unlock } from "@/stores/vault";
import { AuthLayout } from "./AuthLayout";

export function UnlockScreen({ upgrading }: { upgrading: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      await unlock(password);
    } catch (e) {
      setError(e instanceof ApiError && e.code === "wrongPassword" ? "Wrong password. Try again." : errorMessage(e));
      setBusy(false);
      input.current?.select();
      form.current?.getAnimations().forEach((animation) => animation.cancel());
      form.current?.classList.remove("shake");
      void form.current?.offsetWidth; // restarts the animation
      form.current?.classList.add("shake");
    }
  };

  return (
    <AuthLayout title="EnVault is locked">
      {upgrading && (
        <p className="mt-2 max-w-sm text-sm text-muted">
          Enter your password to upgrade your vault to EnVault 2. Your old vault file stays where it is as a backup.
        </p>
      )}
      <form ref={form} onSubmit={submit} className="relative mt-6 w-full max-w-xs">
        <input
          ref={input}
          autoFocus
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          aria-label="Password"
          aria-invalid={Boolean(error)}
          className="input h-11 rounded-full bg-canvas pl-5 pr-12"
        />
        <button
          type="submit"
          aria-label="Unlock"
          disabled={!password || busy}
          className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white transition disabled:bg-ink/15"
        >
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowRight size={16} />}
        </button>
      </form>
      <p role="alert" className="mt-3 min-h-5 max-w-sm text-sm text-danger">
        {error}
      </p>
    </AuthLayout>
  );
}
