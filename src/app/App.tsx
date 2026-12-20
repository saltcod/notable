/**
 * Top-level composition: welcome screen until a folder is chosen, then the
 * sidebar + editor shell with the Cmd+K palette layered on top.
 */

import { useEffect } from "react";
import { useStore, useActiveNote, useActiveNoteKey } from "./store";
import { useSettings } from "./settings";
import { useGlobalHotkeys } from "../hooks/useGlobalHotkeys";
import { useFolderWatcher } from "../hooks/useFolderWatcher";
import { Editor } from "../editor/Editor";
import { Sidebar } from "../ui/Sidebar";
import { TopBar } from "../ui/TopBar";
import { WelcomeScreen } from "../ui/WelcomeScreen";
import { EmptyState } from "../ui/EmptyState";
import { CommandPalette } from "../search/CommandPalette";
import { DeleteNoteDialog } from "../ui/DeleteNoteDialog";
import { Settings } from "../ui/Settings";

export function App() {
  const init = useStore((s) => s.init);
  const loadSettings = useSettings((s) => s.load);
  const status = useStore((s) => s.status);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const settingsOpen = useSettings((s) => s.open);
  const activeNote = useActiveNote();
  const activeNoteKey = useActiveNoteKey();

  useGlobalHotkeys();
  useFolderWatcher();

  useEffect(() => {
    void init();
    void loadSettings();
  }, [init, loadSettings]);

  if (status === "starting" || status === "loading") {
    return <div className="boot" data-tauri-drag-region />;
  }

  // Settings is its own full page, reachable from anywhere.
  if (settingsOpen) {
    return <Settings />;
  }

  if (status === "no-folder") {
    return <WelcomeScreen />;
  }

  return (
    <div className={`shell ${sidebarOpen ? "with-sidebar" : ""}`}>
      {sidebarOpen && <Sidebar />}
      <main className="main">
        <TopBar />
        {activeNote ? (
          <Editor key={activeNoteKey} note={activeNote} editorKey={activeNoteKey ?? activeNote.path} />
        ) : (
          <EmptyState />
        )}
      </main>
      <CommandPalette />
      <DeleteNoteDialog />
    </div>
  );
}
