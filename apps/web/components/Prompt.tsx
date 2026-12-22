"use client";

// The input form: a label, a field with its unit, and a Check button. Typing is
// local; the parent decides what checking does (home hands an amount to /check
// in memory, /check and /linked run in place). Anything passed as children sits
// inside the form, under the field.

import { useEffect, useId, useRef, type ReactNode } from "react";

export function Prompt({
  label,
  value,
  onChange,
  onSubmit,
  error,
  placeholder,
  unit,
  mode = "amount",
  disabled = false,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  error: string | null;
  placeholder: string;
  /** Shown after the input, e.g. "ZEC". */
  unit?: string;
  /** "amount" opens a decimal keyboard; "address" a plain one, no autocapitalisation. */
  mode?: "amount" | "address";
  disabled?: boolean;
  children?: ReactNode;
}) {
  const inputId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // On a slow connection someone can type before the page's scripts have
  // loaded. The field still holds that text when the page comes alive; hand it
  // to the parent, or the next update would wipe it.
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed !== "" && typed !== value) onChange(typed);
    // Deliberately once, when the page comes alive: later typing goes through onChange.
  }, []);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor={inputId} className="mb-2 block text-[15px] font-semibold">
        {label}
      </label>
      <div className="flex max-w-[600px] flex-wrap items-stretch gap-2.5">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-2 rounded-[4px] border border-line-strong bg-sheet px-3.5 focus-within:border-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <input
            ref={inputRef}
            id={inputId}
            inputMode={mode === "amount" ? "decimal" : "text"}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`min-w-0 flex-1 bg-transparent py-2.5 focus-visible:outline-none text-ink outline-none placeholder:text-ink-muted ${mode === "amount" ? "text-xl font-medium" : "font-mono text-[15px]"}`}
          />
          {unit && <span className="text-[15px] font-medium text-ink-muted">{unit}</span>}
        </div>
        <button type="submit" disabled={disabled} className="btn btn-fill max-[480px]:w-full">
          Check
        </button>
      </div>
      {error && (
        <p id={errorId} className="mt-2 text-sm text-risk-high">
          {error}
        </p>
      )}
      {children}
    </form>
  );
}
