"use client";
// Form controls of the editor. All of them are native fields underneath.
import { type ReactNode, useEffect, useId, useState } from "react";
import { clamp } from "@/film/types";
import { decimal } from "@/player/time";

type Option<T extends string> = { value: T; label: string; picture?: ReactNode; /** Why it cannot be chosen. */ closed?: string; title?: string };
type ChoiceProps<T extends string> = {
  legend: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** Choosing the same one again may mean something too. */
  onAgain?: (value: T) => void;
  className?: string;
  hint?: ReactNode;
};

/** One of several, shown as pictures or words side by side. */
export function Choice<T extends string>({ legend, value, options, onChange, onAgain, className = "", hint }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className={`choice ${className}`}>
      <legend>{legend}</legend>
      <div className="choice-row">
        {options.map((option) => (
          <label key={option.value} title={option.closed ?? option.title} data-current={option.value === value || undefined}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={!!option.closed}
              onChange={() => onChange(option.value)}
              onClick={() => {
                if (option.value === value) onAgain?.(option.value);
              }}
            />
            {option.picture}
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {hint ? <p className="hint">{hint}</p> : null}
    </fieldset>
  );
}

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** The slider may end earlier than the field: long shots are rare, and short ones need a fine hand. */
  reach?: number;
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  hint?: ReactNode;
};

/** A slider with a field beside it, for those who know the number. */
export function Slider({ label, value, min, max, step, reach = max, unit, onChange, disabled, hint }: SliderProps) {
  const id = useId();
  const places = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const written = String(Number(value.toFixed(places)));
  const [draft, setDraft] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a change from elsewhere, for example undo, wins over a half-typed number
  useEffect(() => setDraft(null), [value]);
  const finish = () => {
    if (draft === null) return;
    const number = Number(draft.replace(",", "."));
    setDraft(null);
    if (draft.trim() && Number.isFinite(number)) onChange(clamp(number, min, max));
  };
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={reach} step={step} value={Math.min(value, reach)} disabled={disabled} aria-valuetext={`${decimal(value)}${unit ? ` ${unit}` : ""}`} onChange={(event) => onChange(event.target.valueAsNumber)} />
      <span className="slider-field">
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          value={draft ?? written}
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value.replace(/[^\d.,-]/g, "").slice(0, 7))}
          onBlur={finish}
          onKeyDown={(event) => {
            if (event.key === "Enter") finish();
            if (event.key === "Escape") setDraft(null);
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              onChange(clamp(Number((value + (event.key === "ArrowUp" ? step : -step)).toFixed(3)), min, max));
            }
          }}
        />
        {unit ? <span aria-hidden="true">{unit}</span> : null}
      </span>
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
