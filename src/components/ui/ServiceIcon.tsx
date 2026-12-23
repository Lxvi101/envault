import { useState } from "react";
import { findService, type Service } from "@/providers";

const HUES = [212, 262, 330, 12, 28, 160, 185, 235];

const hueOf = (text: string) => HUES[[...text].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) >>> 0, 7) % HUES.length];

interface ServiceIconProps {
  name: string;
  service?: Service;
  customIcon?: string | null;
  size?: number;
}

/** A service's logo on a tile, or the first letter of its name if there is no logo. */
export function ServiceIcon({ name, service, customIcon, size = 36 }: ServiceIconProps) {
  const [failed, setFailed] = useState<string>();
  const src = customIcon ?? service?.logo?.src;
  const tile = { width: size, height: size, borderRadius: size * 0.24 };

  if (!src || src === failed) {
    return (
      <span
        aria-hidden
        style={{ ...tile, background: `hsl(${hueOf(name)} 62% 48%)`, fontSize: size * 0.46 }}
        className="flex shrink-0 items-center justify-center font-semibold text-white"
      >
        {([...name.trim()][0] ?? "?").toUpperCase()}
      </span>
    );
  }

  const onBlack = !customIcon && service?.logo?.onBlack;
  const inset = customIcon ? "88%" : "64%";
  return (
    <span
      aria-hidden
      style={tile}
      className={`flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-inset ring-black/10 ${onBlack ? "bg-[#111]" : "bg-white"}`}
    >
      <img
        src={src}
        alt=""
        draggable={false}
        onError={() => setFailed(src)}
        style={{ width: inset, height: inset }}
        className="object-contain"
      />
    </span>
  );
}

export function ItemIcon({ item, size }: { item: { title: string; provider: string | null; customIcon: string | null }; size?: number }) {
  return <ServiceIcon name={item.title} service={findService(item.provider)} customIcon={item.customIcon} size={size} />;
}
