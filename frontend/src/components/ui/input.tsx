"use client";

import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "cn";

function Input({
  className,
  type,
  ref,
  min,
  max,
  step,
  onKeyDown,
  ...props
}: React.ComponentProps<"input">) {
  const internalRef = React.useRef<HTMLInputElement | null>(null);

  const setRefs = React.useCallback(
    (node: HTMLInputElement | null) => {
      internalRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref]
  );

  const stepValue = (direction: 1 | -1): void => {
    const el = internalRef.current;
    if (!el || el.disabled || el.readOnly) return;

    const parsedStep = step !== undefined && step !== "any" ? Number(step) : 1;
    const stepAmount =
      Number.isFinite(parsedStep) && parsedStep > 0 ? parsedStep : 1;
    const current = el.value === "" ? 0 : Number(el.value);
    const base = Number.isFinite(current) ? current : 0;

    let next = base + direction * stepAmount;
    if (min !== undefined && min !== "" && Number.isFinite(Number(min))) {
      next = Math.max(Number(min), next);
    }
    if (max !== undefined && max !== "" && Number.isFinite(Number(max))) {
      next = Math.min(Number(max), next);
    }

    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )?.set;
    nativeSetter?.call(el, String(next));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  };

  const baseClassName = cn(
    "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
    type === "number" && "pr-7",
    className
  );

  if (type === "number") {
    const hasExplicitWidth = /\bw-/.test(className ?? "");
    const hasMlAuto = /\bml-auto\b/.test(className ?? "");

    const handleNumberKeyDown = (
      e: React.KeyboardEvent<HTMLInputElement>
    ): void => {
      if (e.key === "ArrowUp") {
        e.preventDefault();
        stepValue(1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        stepValue(-1);
      }
      onKeyDown?.(e);
    };

    return (
      <div
        className={cn(
          "relative inline-flex items-center",
          !hasExplicitWidth && "w-full",
          hasMlAuto && "ml-auto"
        )}
      >
        <InputPrimitive
          ref={setRefs}
          type="text"
          inputMode="numeric"
          data-slot="input"
          className={baseClassName}
          onKeyDown={handleNumberKeyDown}
          {...props}
        />
        <div className="absolute right-1 inset-y-0 flex flex-col justify-center">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Aumentar valor"
            disabled={props.disabled || props.readOnly}
            onClick={() => stepValue(1)}
            className="flex h-3 w-4 items-center justify-center rounded-[3px] text-zinc-500 transition-colors hover:bg-white/[0.08] hover:text-zinc-100 disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronUp className="size-2.5 stroke-[2.25]" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Diminuir valor"
            disabled={props.disabled || props.readOnly}
            onClick={() => stepValue(-1)}
            className="flex h-3 w-4 items-center justify-center rounded-[3px] text-zinc-500 transition-colors hover:bg-white/[0.08] hover:text-zinc-100 disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronDown className="size-2.5 stroke-[2.25]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <InputPrimitive
      ref={setRefs}
      type={type}
      min={min}
      max={max}
      step={step}
      onKeyDown={onKeyDown}
      data-slot="input"
      className={baseClassName}
      {...props}
    />
  );
}

export { Input };
