/**
 * The settings page — a full view (not a modal) for appearance, editor
 * typography and git sync. Reached from the top-bar button or ⌘, ; the back
 * button returns to the notes. Every control applies live.
 */

import { useEffect, useState } from "react";
import { useSettings, type Appearance, type FontChoice } from "../app/settings";
import { useStore } from "../app/store";
import {
  getSyncStatus,
  onSyncChanged,
  openExternal,
  setSyncRepo,
  syncNow,
  type SyncStatus,
} from "../files/api";
import { ChevronIcon } from "./Icons";

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "paper", label: "Paper" },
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
  const folder = useStore((s) => s.folder);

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

          <Row label="Formatting toolbar" hint="on text selection">
            <Segmented
              options={[
                { value: "on", label: "On" },
                { value: "off", label: "Off" },
              ]}
              value={settings.selectionToolbar ? "on" : "off"}
              onChange={(v) => update("selectionToolbar", v === "on")}
            />
          </Row>

          <Row label="Name untitled notes" hint="on-device AI, macOS 26+">
            <Segmented
              options={[
                { value: "on", label: "On" },
                { value: "off", label: "Off" },
              ]}
              value={settings.autoName ? "on" : "off"}
              onChange={(v) => update("autoName", v === "on")}
            />
          </Row>

          {folder && <SyncSection folder={folder} />}

          <ShortcutsSection />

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

/**
 * Git sync for the open folder: which repo it pushes to, and how that's going.
 * The status refreshes live from `gitsync:changed` events.
 */
function SyncSection({ folder }: { folder: string }) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Re-render periodically so "last push 3 min ago" stays current.
  const [, tick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      getSyncStatus(folder)
        .then((s) => !cancelled && setStatus(s))
        .catch(console.error);

    getSyncStatus(folder)
      .then((s) => {
        if (cancelled) return;
        setStatus(s);
        setDraft(s.repo ?? "");
      })
      .catch(console.error);
    const unlisten = onSyncChanged(refresh);
    const timer = window.setInterval(() => tick((n) => n + 1), 30_000);

    return () => {
      cancelled = true;
      unlisten.then((off) => off());
      window.clearInterval(timer);
    };
  }, [folder]);

  const changed = draft.trim() !== (status?.repo ?? "");

  const save = async () => {
    setSaving(true);
    setActionError(null);
    try {
      const s = await setSyncRepo(folder, draft);
      setStatus(s);
      setDraft(s.repo ?? "");
    } catch (err) {
      setActionError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const webUrl = status?.webUrl;
  const failed = Boolean(status?.repo && !status.syncing && status.error);

  return (
    <>
      <h2 className="settings-section-title">Sync</h2>
      <p className="settings-section-desc">
        Commits and pushes this folder a few seconds after any change, including edits synced in
        from other devices. The repo must already exist on GitHub.
      </p>

      <Row
        label="GitHub repo"
        hint={
          webUrl ? (
            <button className="settings-link" onClick={() => openExternal(webUrl)}>
              Open ↗
            </button>
          ) : undefined
        }
      >
        <form
          className="settings-repo"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed && !saving) save();
          }}
        >
          <input
            className="settings-text"
            value={draft}
            placeholder="owner/repo"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            onChange={(e) => setDraft(e.target.value)}
          />
          {changed && (
            <button type="submit" className="settings-button" disabled={saving}>
              {saving ? "Saving…" : draft.trim() ? "Save" : "Stop syncing"}
            </button>
          )}
        </form>
      </Row>
      {actionError && <p className="settings-sync-error">{actionError}</p>}

      <Row label="Status">
        <div className="settings-sync-status">
          <span
            className={`settings-sync-text${failed ? " error" : ""}`}
            title={failed ? status?.error ?? undefined : undefined}
          >
            {describeSync(status)}
          </span>
          {status?.repo && (
            <button
              className="settings-button"
              disabled={status.syncing}
              onClick={() => {
                setActionError(null);
                syncNow().catch((err) => setActionError(String(err)));
              }}
            >
              Sync now
            </button>
          )}
        </div>
      </Row>
    </>
  );
}

function describeSync(s: SyncStatus | null): string {
  if (!s) return "Checking…";
  if (!s.repo) return "Off";
  if (s.syncing) return "Syncing…";
  if (s.error) {
    // Drop the "git push -q failed:" prefix; the first line says what went wrong.
    const reason = s.error.replace(/^git .*? failed: /, "").split("\n")[0];
    return `Sync failed: ${reason}`;
  }
  if (s.pending > 0) return `${s.pending} ${s.pending === 1 ? "change" : "changes"} waiting to push`;
  return s.lastPushed ? `Up to date · last push ${timeAgo(s.lastPushed)}` : "Up to date";
}

function timeAgo(ms: number): string {
  const secs = Math.round((Date.now() - ms) / 1000);
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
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

const SHORTCUTS: [string, string][] = [
  ["Search / create note", "⌘T or ⌘K"],
  ["New note", "⌘N"],
  ["Find in note", "⌘I or ⌘F"],
  ["Next / previous match", "⌘G / ⌘⇧G"],
  ["Select word / add next match (multi-cursor)", "⌘D"],
  ["Toggle sidebar", "⌘B"],
  ["Reveal note in Finder", "⌘⌥⇧↑"],
  ["Settings", "⌘,"],
  ["Reload window", "⌘R"],
];

/** Read-only reference of the app's built-in keyboard shortcuts. */
function ShortcutsSection() {
  return (
    <section>
      <h2 className="settings-section-title">Keyboard shortcuts</h2>
      {SHORTCUTS.map(([label, keys]) => (
        <Row key={label} label={label}>
          <kbd className="settings-kbd">{keys}</kbd>
        </Row>
      ))}
    </section>
  );
}
