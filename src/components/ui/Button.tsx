import type { ButtonHTMLAttributes, ReactNode } from "react";

const VARIANTS = {
  primary: "bg-accent text-white hover:brightness-110 active:brightness-95",
  secondary: "border border-line bg-raised hover:bg-ink/5 active:bg-ink/10",
  ghost: "text-muted hover:bg-ink/5 hover:text-ink active:bg-ink/10",
  danger: "bg-[#d1242f] text-white hover:brightness-110 active:brightness-95",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
}

export function Button({ variant = "secondary", className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  /** Names the button for screen readers, and shows as its tooltip. */
  label: string;
  children: ReactNode;
}

export function IconButton({ label, className = "", ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-ink/10 hover:text-ink disabled:pointer-events-none disabled:opacity-40 ${className}`}
      {...props}
    />
  );
}
