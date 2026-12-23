import { X } from "lucide-react";
import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { closeDialog } from "@/stores/ui";
import { IconButton } from "./Button";

interface DialogProps {
  title: string;
  children: ReactNode;
  /** Buttons at the bottom. A submit button there triggers `onSubmit`. */
  footer?: ReactNode;
  onSubmit?: () => void;
  width?: string;
  /** Shows no title bar; the title is still announced. */
  bare?: boolean;
}

/** A modal on top of the native `<dialog>`, which takes care of focus and Escape. */
export function Dialog({ title, children, footer, onSubmit, width = "max-w-md", bare }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // The native choice would be the first button, which is "Close".
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog.close();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit?.();
  };

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        closeDialog();
      }}
      onMouseDown={(e) => e.target === ref.current && closeDialog()}
      className={`fade m-auto max-h-[86vh] w-[calc(100vw-48px)] ${width} overflow-hidden rounded-2xl bg-canvas p-0 text-ink shadow-dialog`}
    >
      <form onSubmit={submit} className="flex max-h-[86vh] flex-col">
        {!bare && (
          <header className="flex items-center justify-between px-5 pb-1 pt-4">
            <h2 className="text-[17px] font-semibold">{title}</h2>
            <IconButton label="Close" onClick={closeDialog}>
              <X size={16} />
            </IconButton>
          </header>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto ${bare ? "" : "px-5 py-3"}`}>{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </form>
    </dialog>
  );
}
