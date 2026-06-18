/**
 * Image node that keeps the folder portable.
 *
 * On disk (in Markdown) an image is stored as a *relative* path —
 * `![](images/foo.png)` — so the notes folder can be moved, synced or opened
 * in Obsidian and still resolve. Inside the webview a relative path can't load
 * a real file, and Tauri's asset protocol proved unreliable here, so we render
 * the `<img>` by reading the file's bytes through Rust and turning them into a
 * Blob URL. The stored `src` attribute (what tiptap-markdown serialises) stays
 * relative; only the rendered DOM `src` is a Blob URL.
 */

import Image from "@tiptap/extension-image";
import { invoke } from "@tauri-apps/api/core";
import { useStore } from "../app/store";

const ALREADY_RESOLVED = /^(https?:|data:|blob:|asset:|tauri:|file:)/i;

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
};

// Cache Blob URLs by absolute path so re-renders don't re-read the file.
const blobUrlCache = new Map<string, string>();

/** Resolve a stored (possibly URL-encoded, relative) src to an absolute path. */
function toAbsolutePath(src: string): string | null {
  const folder = useStore.getState().folder;
  if (!folder) return null;
  // Markdown paths are URL-encoded (`My%20Note/pic.jpg`); the file on disk has
  // literal spaces, so decode before joining.
  let rel = src;
  try {
    rel = decodeURIComponent(src);
  } catch {
    /* not valid percent-encoding — use as-is */
  }
  return rel.startsWith("/") ? rel : `${folder}/${rel}`;
}

/** Read the file's bytes via Rust and return a displayable Blob URL. */
async function loadBlobUrl(absPath: string): Promise<string | null> {
  const cached = blobUrlCache.get(absPath);
  if (cached) return cached;
  try {
    const buffer = await invoke<ArrayBuffer>("read_media", { path: absPath });
    const ext = absPath.split(".").pop()?.toLowerCase() ?? "";
    const type = MIME_BY_EXT[ext] ?? "image/png";
    const url = URL.createObjectURL(new Blob([buffer], { type }));
    blobUrlCache.set(absPath, url);
    return url;
  } catch (err) {
    console.error("Failed to read image", absPath, err);
    return null;
  }
}

export const FileImage = Image.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("img");
      const { src, alt, title } = node.attrs as { src?: string; alt?: string; title?: string };
      if (alt) dom.alt = alt;
      if (title) dom.title = title;

      if (src && ALREADY_RESOLVED.test(src)) {
        dom.src = src;
      } else if (src) {
        const abs = toAbsolutePath(src);
        if (abs) {
          void loadBlobUrl(abs).then((url) => {
            if (url) dom.src = url;
          });
        }
      }

      return { dom };
    };
  },
});
