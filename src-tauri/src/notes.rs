//! Filesystem source of truth for notes.
//!
//! Every note is a plain Markdown file inside the user-selected folder.
//! These commands are the only place that touches the disk, so the rest of
//! the app can treat the folder as an ordinary directory of `.md` files.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// A single Markdown note, with enough metadata for listing, search and the
/// editor. `content` is the raw Markdown on disk.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteFile {
    /// Absolute path to the `.md` file — the stable identity of a note.
    pub path: String,
    /// Display title, derived from the filename (without the `.md` extension).
    pub title: String,
    /// Last-modified time in milliseconds since the Unix epoch.
    pub modified: u64,
    /// Raw Markdown contents of the file.
    pub content: String,
}

fn modified_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_markdown(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("md") | Some("markdown") | Some("mdown") | Some("mkd")
    )
}

fn title_from_path(path: &Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string()
}

fn read_note_file(path: &Path) -> Option<NoteFile> {
    if !is_markdown(path) || !path.is_file() {
        return None;
    }
    let content = fs::read_to_string(path).ok()?;
    Some(NoteFile {
        path: path.to_string_lossy().to_string(),
        title: title_from_path(path),
        modified: modified_ms(path),
        content,
    })
}

/// Turn an arbitrary title into a filesystem-safe filename stem.
/// We keep this conservative so notes stay portable across operating systems.
fn sanitize_title(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').trim();
    if trimmed.is_empty() {
        "Untitled".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Find a `.md` path in `dir` for `stem` that does not collide with an
/// existing file, appending " 2", " 3", … as needed.
fn unique_path(dir: &Path, stem: &str) -> PathBuf {
    let candidate = dir.join(format!("{stem}.md"));
    if !candidate.exists() {
        return candidate;
    }
    let mut n = 2;
    loop {
        let candidate = dir.join(format!("{stem} {n}.md"));
        if !candidate.exists() {
            return candidate;
        }
        n += 1;
    }
}

/// List every Markdown note in `dir`, newest first, with full contents loaded.
/// Contents are small Markdown files, so eager loading keeps search instant.
#[tauri::command]
pub fn list_notes(dir: String) -> Result<Vec<NoteFile>, String> {
    let dir = PathBuf::from(&dir);
    if !dir.is_dir() {
        return Err(format!("Not a folder: {}", dir.display()));
    }

    let mut notes: Vec<NoteFile> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| read_note_file(&entry.path()))
        .collect();

    notes.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(notes)
}

/// Read a single note from disk (used to refresh the editor after an external
/// change).
#[tauri::command]
pub fn read_note(path: String) -> Result<NoteFile, String> {
    read_note_file(&PathBuf::from(&path)).ok_or_else(|| format!("Could not read note: {path}"))
}

/// Write Markdown back to disk. The folder remains the source of truth.
#[tauri::command]
pub fn write_note(path: String, content: String) -> Result<u64, String> {
    let path = PathBuf::from(&path);
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(modified_ms(&path))
}

/// Create a new empty note titled `title` inside `dir`, returning its metadata.
#[tauri::command]
pub fn create_note(dir: String, title: String) -> Result<NoteFile, String> {
    let dir = PathBuf::from(&dir);
    if !dir.is_dir() {
        return Err(format!("Not a folder: {}", dir.display()));
    }
    let stem = sanitize_title(&title);
    let path = unique_path(&dir, &stem);
    // Seed the file with an empty body; the title lives in the filename.
    fs::write(&path, "").map_err(|e| e.to_string())?;
    read_note_file(&path).ok_or_else(|| "Failed to create note".to_string())
}

/// Rename a note by changing its filename (its title). Returns the new metadata.
#[tauri::command]
pub fn rename_note(path: String, new_title: String) -> Result<NoteFile, String> {
    let old = PathBuf::from(&path);
    let dir = old
        .parent()
        .ok_or_else(|| "Note has no parent folder".to_string())?;
    let stem = sanitize_title(&new_title);

    // No-op if the title is unchanged.
    if title_from_path(&old) == stem {
        return read_note_file(&old).ok_or_else(|| "Could not read note".to_string());
    }

    let new_path = unique_path(dir, &stem);
    fs::rename(&old, &new_path).map_err(|e| e.to_string())?;
    read_note_file(&new_path).ok_or_else(|| "Failed to rename note".to_string())
}

/// Delete a note from disk.
#[tauri::command]
pub fn delete_note(path: String) -> Result<(), String> {
    fs::remove_file(PathBuf::from(&path)).map_err(|e| e.to_string())
}

/// Save raw image bytes into `<folder>/images/`, returning the path relative
/// to the folder (e.g. `images/image-123.png`). Keeping images beside the
/// notes — and referencing them relatively — means the whole folder stays
/// portable and self-contained.
/// Pick a fresh `images/<name>.<ext>` path inside `folder`, creating the
/// `images` dir if needed. Returns (absolute path, name).
fn fresh_image_path(folder: &str, ext: &str) -> Result<(PathBuf, String), String> {
    let images_dir = PathBuf::from(folder).join("images");
    fs::create_dir_all(&images_dir).map_err(|e| e.to_string())?;

    let clean_ext = ext.trim_start_matches('.').to_lowercase();
    let clean_ext = if clean_ext.is_empty() { "png".to_string() } else { clean_ext };

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);

    // Disambiguate in the unlikely event of a same-nanosecond collision.
    let mut name = format!("image-{nanos}.{clean_ext}");
    let mut path = images_dir.join(&name);
    let mut n = 1;
    while path.exists() {
        name = format!("image-{nanos}-{n}.{clean_ext}");
        path = images_dir.join(&name);
        n += 1;
    }
    Ok((path, name))
}

#[tauri::command]
pub fn save_image(folder: String, data: Vec<u8>, ext: String) -> Result<String, String> {
    let (path, name) = fresh_image_path(&folder, &ext)?;
    fs::write(&path, data).map_err(|e| e.to_string())?;
    Ok(format!("images/{name}"))
}

/// Copy an existing image file (chosen via the file picker) into the folder's
/// `images/` directory, returning its new relative path.
#[tauri::command]
pub fn import_image(folder: String, src: String) -> Result<String, String> {
    let src_path = PathBuf::from(&src);
    let ext = src_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png");
    let (dest, name) = fresh_image_path(&folder, ext)?;
    fs::copy(&src_path, &dest).map_err(|e| e.to_string())?;
    Ok(format!("images/{name}"))
}

/// Read an arbitrary file (an embedded image) as raw bytes. The frontend turns
/// these into a Blob URL for display — sidestepping the asset protocol, which
/// proved unreliable in the webview. Returned as a binary IPC response so the
/// bytes aren't bloated into a JSON number array.
#[tauri::command]
pub fn read_media(path: String) -> Result<tauri::ipc::Response, String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}
