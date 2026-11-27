"use client";

import React from "react";
import { Check } from "lucide-react";
import { cn } from "cn";

export interface CheckboxProps {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly className?: string;
  readonly "aria-label"?: string;
}

export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  className,
  "aria-label": ariaLabel,
}: CheckboxProps): React.JSX.Element {
  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center shrink-0",
        className
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onCheckedChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "size-4 rounded-[4px] border flex items-center justify-center transition-colors",
          checked
            ? "bg-zinc-100 border-zinc-100 text-zinc-950"
            : "bg-[#09090B] border-white/[0.18] text-transparent hover:border-white/[0.3]",
          "peer-focus-visible:border-zinc-400 peer-focus-visible:ring-1 peer-focus-visible:ring-zinc-400/50",
          disabled && "opacity-50 cursor-not-allowed"
        )}
      >
        <Check className="size-3 stroke-[2.5]" />
      </span>
    </span>
  );
}
