/**
 * User preferences: appearance (theme), and the editor's typography & width.
 *
 * Settings persist in the same Tauri store file as the rest of the app's
 * preferences, and are applied to the document as a `data-theme` attribute plus
 * a handful of CSS custom properties that `global.css` reads.
 */

import { create } from "zustand";
import { load, type Store } from "@tauri-apps/plugin-store";

export type Appearance = "system" | "light" | "dark";
export type FontChoice = "sans" | "serif" | "mono";

export interface Settings {
  appearance: Appearance;
  font: FontChoice;
  /** Body font size in px. */
  fontSize: number;
  /** Unitless line height. */
  lineHeight: number;
  /** Max editor column width in px. */
  editorWidth: number;
}

export const DEFAULT_SETTINGS: Settings = {
  appearance: "system",
  font: "sans",
  fontSize: 17,
  lineHeight: 1.72,
  editorWidth: 720,
};

const STORE_FILE = "notable.json";
const SETTINGS_KEY = "settings";

let storePromise: Promise<Store> | null = null;
function getStore(): Promise<Store> {
  if (!storePromise) storePromise = load(STORE_FILE, { autoSave: true, defaults: {} });
  return storePromise;
}

const FONT_VAR: Record<FontChoice, string> = {
  sans: "var(--font-sans)",
  serif: "var(--font-serif)",
  mono: "var(--font-mono)",
};

function resolveTheme(appearance: Appearance): "light" | "dark" {
  if (appearance !== "system") return appearance;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Reflect settings onto the document so the CSS picks them up. */
export function applySettings(s: Settings): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(s.appearance);
  root.style.setProperty("--user-font", FONT_VAR[s.font]);
  root.style.setProperty("--user-font-size", `${s.fontSize}px`);
  root.style.setProperty("--user-line-height", String(s.lineHeight));
  root.style.setProperty("--editor-width", `${s.editorWidth}px`);
}

interface SettingsState {
  settings: Settings;
  open: boolean;
  /** Load saved settings and apply them. */
  load: () => Promise<void>;
  /** Update one setting: store it, persist it, and apply it live. */
  update: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Restore every setting to its default. */
  reset: () => void;
  setOpen: (open: boolean) => void;
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  open: false,

  load: async () => {
    const store = await getStore();
    const saved = (await store.get<Partial<Settings>>(SETTINGS_KEY)) ?? {};
    const settings = { ...DEFAULT_SETTINGS, ...saved };
    set({ settings });
    applySettings(settings);
  },

  update: (key, value) => {
    const settings = { ...get().settings, [key]: value };
    set({ settings });
    applySettings(settings);
    void getStore().then((store) => store.set(SETTINGS_KEY, settings));
  },

  reset: () => {
    set({ settings: DEFAULT_SETTINGS });
    applySettings(DEFAULT_SETTINGS);
    void getStore().then((store) => store.set(SETTINGS_KEY, DEFAULT_SETTINGS));
  },

  setOpen: (open) => set({ open }),
}));

// Follow the OS theme live while the user is on "System".
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  const { settings } = useSettings.getState();
  if (settings.appearance === "system") applySettings(settings);
});
