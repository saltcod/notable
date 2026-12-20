import ReactDOM from "react-dom/client";
import "@fontsource-variable/manrope";
import { App } from "./app/App";
import "./styles/global.css";

// Set the default theme before first paint so there's no flash before saved
// settings load and possibly override it. Matches DEFAULT_SETTINGS.appearance.
document.documentElement.dataset.theme = "paper";

// NOTE: We intentionally do not wrap in <React.StrictMode>. Its dev-only
// double mount/unmount recreates the Tiptap editor (destroying the first
// instance) and double-registers the webview drag-drop listener, which left
// image inserts targeting a destroyed editor. One mount keeps refs honest.
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<App />);
