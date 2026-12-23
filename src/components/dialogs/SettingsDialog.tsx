import { useId, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { updateSettings, useSettings, type Settings } from "@/stores/settings";
import { attempt, toast } from "@/stores/toasts";
import { bootstrap, useVault } from "@/stores/vault";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { PasswordInput } from "../ui/PasswordInput";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="section-title mb-1.5 px-0">{title}</h3>
      <div className="divide-y divide-line rounded-xl border border-line">{children}</div>
    </section>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-2.5">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children(id)}
    </div>
  );
}

function Choice<T extends string | number>({ id, value, options, onChange }: { id: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(options.find(([option]) => String(option) === e.target.value)![0])}
      className="input h-8 w-auto shrink-0 py-0 text-sm"
    >
      {options.map(([option, label]) => (
        <option key={option} value={option}>
          {label}
        </option>
      ))}
    </select>
  );
}

const THEMES: [Settings["theme"], string][] = [["system", "Match system"], ["light", "Light"], ["dark", "Dark"]];
const LOCK_TIMES: [number, string][] = [[1, "1 minute"], [5, "5 minutes"], [10, "10 minutes"], [30, "30 minutes"], [60, "1 hour"], [240, "4 hours"], [0, "Never"]];
const CLEAR_TIMES: [number, string][] = [[15, "15 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [0, "Never"]];

export function SettingsDialog() {
  const settings = useSettings();
  const { folder, autoUnlock, hasLegacyFiles, unreadable } = useVault();
  const [changingPassword, setChangingPassword] = useState(false);

  const toggleAutoUnlock = (enabled: boolean) =>
    attempt(async () => {
      await api.setAutoUnlock(enabled);
      await bootstrap();
    });

  return (
    <Dialog title="Settings" width="max-w-xl">
      {hasLegacyFiles && <LegacyFiles />}

      <Section title="General">
        <Setting label="Appearance">
          {(id) => <Choice id={id} value={settings.theme} options={THEMES} onChange={(theme) => updateSettings({ theme })} />}
        </Setting>
        <Setting label="Clear copied secrets after">
          {(id) => <Choice id={id} value={settings.clearClipboardSeconds} options={CLEAR_TIMES} onChange={(clearClipboardSeconds) => updateSettings({ clearClipboardSeconds })} />}
        </Setting>
      </Section>

      <Section title="Security">
        <Setting label="Open without a password on this computer" hint="Keeps your vault's key in the system keychain. Anyone who can use your account can open EnVault.">
          {(id) => (
            <input id={id} type="checkbox" checked={autoUnlock} onChange={(e) => void toggleAutoUnlock(e.target.checked)} className="h-4 w-4 shrink-0 accent-accent" />
          )}
        </Setting>
        {!autoUnlock && (
          <Setting label="Lock when idle for">
            {(id) => <Choice id={id} value={settings.autoLockMinutes} options={LOCK_TIMES} onChange={(autoLockMinutes) => updateSettings({ autoLockMinutes })} />}
          </Setting>
        )}
        {changingPassword ? (
          <ChangePassword onDone={() => setChangingPassword(false)} />
        ) : (
          <Setting label="Vault password">
            {(id) => (
              <Button id={id} onClick={() => setChangingPassword(true)}>
                Change…
              </Button>
            )}
          </Setting>
        )}
      </Section>

      <Section title="Storage">
        <div className="px-4 py-2.5 text-sm">
          Vault folder
          <p className="selectable mt-0.5 break-all text-xs text-muted">{folder}</p>
          {unreadable > 0 && (
            <p className="mt-2 text-xs text-warning">
              {unreadable === 1 ? "1 file" : `${unreadable} files`} here can't be read: still downloading, damaged, or
              encrypted for a different vault. EnVault leaves such files alone.
            </p>
          )}
        </div>
      </Section>
    </Dialog>
  );
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (next !== confirmation) return toast("The new passwords don't match", { kind: "error" });
    setBusy(true);
    const done = await attempt(() => api.changePassword(current, next));
    setBusy(false);
    if (!done) return;
    toast("Password changed");
    onDone();
  };

  return (
    <div className="space-y-2 px-4 py-3">
      <PasswordInput autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" aria-label="Current password" />
      <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password" aria-label="New password" />
      <PasswordInput value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="Repeat new password" aria-label="Repeat new password" />
      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" disabled={busy || !current || !next || !confirmation} onClick={() => void save()}>
          Change password
        </Button>
      </div>
    </div>
  );
}

function LegacyFiles() {
  const hasPlaintextPassword = useVault((s) => s.hasPlaintextPassword);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    const done = await attempt(async () => {
      await api.deleteLegacyFiles(password);
      await bootstrap();
    });
    if (done) toast("Deleted the old files");
    else setBusy(false);
  };

  return (
    <section className={`mb-5 rounded-xl border px-4 py-3 ${hasPlaintextPassword ? "border-danger/50 bg-danger/5" : "border-line"}`}>
      <h3 className="text-sm font-semibold">Files left over from EnVault 1</h3>
      <p className="mt-1 text-sm text-muted">
        {hasPlaintextPassword
          ? "“YOLO mode” in EnVault 1 saved your password in your vault folder without encrypting it, so everything that syncs the folder has a copy. Delete the old files, then change your password."
          : "Your old vault is still here as a backup. Once you have checked that everything arrived, you can delete it."}
      </p>
      <div className="mt-3 flex gap-2">
        <div className="flex-1">
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password to confirm" aria-label="Password" />
        </div>
        <Button variant="danger" className="h-[38px]" disabled={!password || busy} onClick={() => void remove()}>
          Delete old files
        </Button>
      </div>
    </section>
  );
}
