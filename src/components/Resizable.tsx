import { useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";

interface ResizableProps {
  /** Remembered under this name. */
  name: string;
  initial: number;
  min: number;
  max: number;
  className?: string;
  children: ReactNode;
}

/** A column whose right edge can be dragged. */
export function Resizable({ name, initial, min, max, className = "", children }: ResizableProps) {
  const key = `envault:width:${name}`;
  const [width, setWidth] = useState(() => Number(localStorage.getItem(key)) || initial);
  const clamp = (value: number) => Math.round(Math.min(max, Math.max(min, value)));

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    const left = e.currentTarget.parentElement!.getBoundingClientRect().left;
    setWidth(clamp(e.clientX - left));
  };

  return (
    <div style={{ width: clamp(width) } satisfies CSSProperties} className={`relative shrink-0 border-r border-line ${className}`}>
      {children}
      <div
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={drag}
        onPointerUp={() => localStorage.setItem(key, String(width))}
        onDoubleClick={() => {
          setWidth(initial);
          localStorage.removeItem(key);
        }}
        className="absolute inset-y-0 -right-[3px] z-10 w-[5px] cursor-col-resize"
      />
    </div>
  );
}
