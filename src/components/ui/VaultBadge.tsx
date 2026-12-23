import { vaultColor } from "@/lib/colors";

export function VaultBadge({ name, color, size = 18 }: { name: string; color: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, borderRadius: size * 0.28, fontSize: size * 0.58, background: vaultColor(color) }}
      className="inline-flex shrink-0 items-center justify-center font-semibold leading-none text-white"
    >
      {([...name.trim()][0] ?? "V").toUpperCase()}
    </span>
  );
}
