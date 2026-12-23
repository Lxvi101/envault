import { useEffect } from "react";
import { useSettings } from "@/stores/settings";
import { lock, useVault } from "@/stores/vault";

const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
const CHECK_EVERY_MS = 5000;

/** Locks the vault after a while without input. Time spent asleep counts. */
export function useAutoLock() {
  const minutes = useSettings((s) => s.autoLockMinutes);
  const autoUnlock = useVault((s) => s.autoUnlock);

  useEffect(() => {
    // Someone who opens the vault without a password has no use for it locking itself.
    if (!minutes || autoUnlock) return;
    let lastActivity = Date.now();
    const isExpired = () => Date.now() - lastActivity > minutes * 60_000;
    const lockIfExpired = () => isExpired() && void lock();
    const onActivity = () => {
      // After waking up, input can arrive before the timer does. It mustn't extend the session.
      if (isExpired()) void lock();
      else lastActivity = Date.now();
    };
    for (const type of ACTIVITY) addEventListener(type, onActivity, { capture: true, passive: true });
    const timer = setInterval(lockIfExpired, CHECK_EVERY_MS);
    return () => {
      for (const type of ACTIVITY) removeEventListener(type, onActivity, { capture: true });
      clearInterval(timer);
    };
  }, [minutes, autoUnlock]);
}
