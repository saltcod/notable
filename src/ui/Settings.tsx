/**
 * The settings page — a full view (not a modal) for appearance and editor
 * typography. Reached from the top-bar button or ⌘, ; the back button returns
 * to the notes. Every control applies live.
 */

import { useEffect } from "react";
import { useSettings, type Appearance, type FontChoice } from "../app/settings";
import { ChevronIcon } from "./Icons";

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const FONTS: { value: FontChoice; label: string }[] = [
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Mono" },
];

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function Settings() {
  const close = () => useSettings.getState().setOpen(false);
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const reset = useSettings((s) => s.reset);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="settings-page">
      <header className="settings-page-bar" data-tauri-drag-region>
        <button className="topbar-button settings-back" title="Back" onClick={close}>
          <ChevronIcon size={18} />
        </button>
        <span className="settings-page-title">Settings</span>
      </header>

      <div className="settings-page-scroll">
        <div className="settings-page-content">
          <Row label="Appearance">
            <Segmented
              options={APPEARANCES}
              value={settings.appearance}
              onChange={(v) => update("appearance", v)}
            />
          </Row>

          <Row label="Font">
            <Segmented
              options={FONTS}
              value={settings.font}
              onChange={(v) => update("font", v)}
            />
          </Row>

          <Row label="Font size" hint="px">
            <NumberInput
              value={settings.fontSize}
              min={11}
              max={28}
              step={1}
              onChange={(v) => update("fontSize", v)}
            />
          </Row>

          <Row label="Line height">
            <NumberInput
              value={settings.lineHeight}
              min={1}
              max={2.5}
              step={0.05}
              onChange={(v) => update("lineHeight", v)}
            />
          </Row>

          <Row label="Editor width" hint="px">
            <NumberInput
              value={settings.editorWidth}
              min={480}
              max={1200}
              step={10}
              onChange={(v) => update("editorWidth", v)}
            />
          </Row>

          <div className="settings-footer">
            <button className="settings-reset" onClick={reset}>
              Reset to defaults
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="settings-row">
      <label className="settings-row-label">
        {label}
        {hint && <span className="settings-row-hint">{hint}</span>}
      </label>
      <div className="settings-row-control">{children}</div>
    </div>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="settings-segmented">
      {options.map((opt) => (
        <button
          key={opt.value}
          className={value === opt.value ? "active" : ""}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function NumberInput({
  value,
  min,
  max,
  step,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <input
      type="number"
      className="settings-number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
      onBlur={(e) => {
        const n = Number(e.target.value);
        onChange(clamp(Number.isFinite(n) ? n : min, min, max));
      }}
    />
  );
}
