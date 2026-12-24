//! Suggests titles for untitled notes by running the bundled `notable-titler`
//! helper, which asks Apple's on-device model.

use std::io::Write;
use std::process::{Command, Stdio};

const MAX_TITLE_CHARS: usize = 60;

/// Reduce the model's reply to something that works as a filename.
fn clean_title(reply: &str) -> Option<String> {
    let line = reply.lines().map(str::trim).find(|l| !l.is_empty())?;
    let line = line.strip_prefix("Title:").unwrap_or(line).replace(": ", " - ");
    let line = line.trim_matches(|c: char| c.is_whitespace() || "\"'“”#*_`.".contains(c));
    let title: String = line.chars().take(MAX_TITLE_CHARS).collect();
    let title = title.trim();
    (!title.is_empty()).then(|| title.to_string())
}

fn run_helper(content: &str) -> Result<String, String> {
    // Tauri puts sidecar binaries next to the app's own executable.
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut child = Command::new(exe.with_file_name("notable-titler"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    // Dropping stdin after writing closes it, so the helper sees end of input.
    child
        .stdin
        .take()
        .ok_or("no stdin")?
        .write_all(content.as_bytes())
        .map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    clean_title(&String::from_utf8_lossy(&out.stdout)).ok_or_else(|| "empty title".to_string())
}

/// Async so generation (a second or so) doesn't block the UI thread.
#[tauri::command]
pub async fn suggest_title(content: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run_helper(&content))
        .await
        .map_err(|e| e.to_string())?
}
