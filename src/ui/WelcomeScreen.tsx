/**
 * First-run / no-folder screen. The app does nothing until it points at a
 * folder the user owns — reinforcing that their files come first.
 */

import { useStore } from "../app/store";
import { FolderIcon } from "./Icons";

export function WelcomeScreen() {
  const chooseFolder = useStore((s) => s.chooseFolder);

  return (
    <div className="welcome" data-tauri-drag-region>
      <div className="welcome-card">
        <div className="welcome-mark">
          <FolderIcon size={26} />
        </div>
        <h1 className="welcome-title">Notable</h1>
        <p className="welcome-subtitle">
          A local-first notes app. Your notes are ordinary Markdown files in a
          folder you choose — yours to keep, with or without this app.
        </p>
        <button className="welcome-button" onClick={() => void chooseFolder()}>
          Choose your notes folder
        </button>
      </div>
    </div>
  );
}
