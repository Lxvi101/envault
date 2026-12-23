import { CircleAlert } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { dismissToast, useToast } from "@/stores/toasts";
import { useUi } from "@/stores/ui";

export function Toaster() {
  const toast = useToast((s) => s.toast);
  const dialog = useUi((s) => s.dialog);
  const [host, setHost] = useState<Element>(document.body);

  // An open <dialog> covers everything outside it, so the toast has to move inside.
  useLayoutEffect(() => setHost(document.querySelector("dialog") ?? document.body), [dialog]);

  return createPortal(
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center">
      {toast && (
        <div
          key={toast.id}
          className="appear pointer-events-auto flex max-w-lg items-center gap-2.5 rounded-xl bg-[#25272c] px-4 py-2.5 text-sm text-white shadow-popover ring-1 ring-white/10"
        >
          {toast.kind === "error" && <CircleAlert size={16} className="shrink-0 text-[#ff7b7b]" />}
          <span className="selectable">{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="font-semibold text-[#79b4ff] hover:underline"
              onClick={() => {
                dismissToast();
                toast.action!.run();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>,
    host,
  );
}
