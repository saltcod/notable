//! Auto-commits and pushes the notes folder to a git remote.
//!
//! If the open folder is the root of a git work tree with an `origin` remote,
//! any change inside it — saved in Notable or synced in from elsewhere (e.g.
//! iCloud from a phone) — is committed and pushed once things have been quiet
//! for a few seconds. Other folders are left untouched.
//!
//! The settings page can point a folder at a repo; if the folder isn't a repo
//! yet, one is created with its history in the app's data dir (the folder only
//! gets a one-line `.git` gitfile), so `.git` never lives in a cloud-synced
//! folder.

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// How long the folder must be quiet before committing. Notable saves as you
/// type, so this batches a burst of edits into a single commit.
const QUIET_PERIOD: Duration = Duration::from_secs(5);

/// Emitted whenever sync status may have changed; the UI re-fetches status.
const CHANGED_EVENT: &str = "gitsync:changed";

enum Msg {
    /// Something in the folder changed — sync after the quiet period.
    Changed,
    /// "Sync now" — sync immediately.
    Now,
}

/// In-memory sync state for the active folder (the rest of the status is
/// read from git itself, so it survives restarts).
#[derive(Default)]
struct Runtime {
    syncing: bool,
    error: Option<String>,
}

struct Active {
    dir: PathBuf,
    tx: Sender<Msg>,
    runtime: Arc<Mutex<Runtime>>,
    /// Kept alive for as long as the folder syncs. Dropping `Active` drops the
    /// watcher and `tx`, disconnecting the channel and ending the sync thread.
    _watcher: RecommendedWatcher,
}

#[derive(Default)]
pub struct GitSyncState(Mutex<Option<Active>>);

/// What the settings page shows.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    /// `owner/name` for GitHub remotes, otherwise the raw remote URL. `None`
    /// when the folder isn't syncing.
    repo: Option<String>,
    /// Link to the repo on GitHub, when it's a GitHub remote.
    web_url: Option<String>,
    syncing: bool,
    /// The last sync's error, if it failed.
    error: Option<String>,
    /// Time of the newest commit on the remote branch, in ms since the epoch.
    last_pushed: Option<u64>,
    /// Commits made locally that haven't reached the remote yet.
    pending: u32,
}

// ---------------------------------------------------------------------------
// git helpers

fn git(dir: &Path, args: &[&str]) -> Result<Output, String> {
    Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .map_err(|e| format!("could not run git: {e}"))
}

/// Run git and turn a non-zero exit into an error carrying its stderr.
fn git_ok(dir: &Path, args: &[&str]) -> Result<Output, String> {
    let out = git(dir, args)?;
    if out.status.success() {
        Ok(out)
    } else {
        Err(format!(
            "git {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

/// Trimmed stdout of a successful git command.
fn git_out(dir: &Path, args: &[&str]) -> Result<String, String> {
    Ok(String::from_utf8_lossy(&git_ok(dir, args)?.stdout).trim().to_string())
}

/// True when `dir` is itself the root of a git work tree — not merely inside
/// one. We must never auto-commit a parent repo, like a code project that
/// happens to contain the notes folder.
fn is_repo_root(dir: &Path) -> bool {
    let Ok(top) = git_out(dir, &["rev-parse", "--show-toplevel"]) else {
        return false;
    };
    match (fs::canonicalize(top), fs::canonicalize(dir)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

fn origin_url(dir: &Path) -> Option<String> {
    git_out(dir, &["remote", "get-url", "origin"])
        .ok()
        .filter(|s| !s.is_empty())
}

fn is_synced_repo(dir: &Path) -> bool {
    is_repo_root(dir) && origin_url(dir).is_some()
}

// ---------------------------------------------------------------------------
// repo naming

/// Extract `owner/name` from any common GitHub form: `owner/name`,
/// `github.com/owner/name`, web URLs, and HTTPS or SSH clone URLs.
fn github_slug(input: &str) -> Option<String> {
    let s = input.trim();
    let rest = [
        "git@github.com:",
        "ssh://git@github.com/",
        "https://github.com/",
        "http://github.com/",
        "github.com/",
    ]
    .iter()
    .find_map(|p| s.strip_prefix(p))
    .unwrap_or(s);
    let rest = rest.trim_end_matches('/');
    let rest = rest.strip_suffix(".git").unwrap_or(rest);

    let mut parts = rest.split('/');
    let (owner, name) = (parts.next()?, parts.next()?);
    // GitHub owners are alphanumerics and dashes; repo names may add `_` `.`.
    let owner_ok = !owner.is_empty() && owner.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    let name_ok = !name.is_empty()
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    (parts.next().is_none() && owner_ok && name_ok).then(|| format!("{owner}/{name}"))
}

/// Turn what the user typed into a remote URL. GitHub repos become SSH clone
/// URLs; anything else that looks like a git URL is used as-is.
fn normalize_remote(input: &str) -> Result<String, String> {
    let s = input.trim();
    if let Some(slug) = github_slug(s) {
        return Ok(format!("git@github.com:{slug}.git"));
    }
    if s.contains("://") || s.contains('@') {
        return Ok(s.to_string());
    }
    Err("Enter a GitHub repo like owner/name, or a full git URL.".to_string())
}

// ---------------------------------------------------------------------------
// syncing

fn commit_message(dir: &Path) -> Result<String, String> {
    let names = git_out(dir, &["diff", "--cached", "--name-only"])?;
    let files: Vec<&str> = names.lines().collect();
    Ok(match files.as_slice() {
        [one] => format!("Update {one}"),
        many => format!("Update {} files", many.len()),
    })
}

/// Stage everything, commit if anything changed, and push if we're ahead of
/// the upstream (which also retries pushes that failed while offline).
pub fn sync(dir: &Path) -> Result<(), String> {
    // `--ignore-errors` skips files git can't read right now — e.g. iCloud
    // placeholders that haven't downloaded yet — instead of aborting the
    // whole sync. They're picked up on a later pass.
    if let Err(e) = git_ok(dir, &["add", "-A", "--ignore-errors"]) {
        eprintln!("[gitsync] {e}");
    }

    // `diff --cached --quiet` exits 1 when something is staged.
    if !git(dir, &["diff", "--cached", "--quiet"])?.status.success() {
        let message = commit_message(dir)?;
        git_ok(dir, &["commit", "-q", "-m", &message])?;
    }

    // An empty folder has no commits yet, so there's nothing to push.
    if git_out(dir, &["rev-parse", "--verify", "-q", "HEAD"]).is_err() {
        return Ok(());
    }
    match git_out(dir, &["rev-list", "--count", "@{upstream}..HEAD"]) {
        Ok(ahead) if ahead == "0" => {}
        Ok(_) => {
            git_ok(dir, &["push", "-q"])?;
        }
        // No upstream yet: the first push to a newly set repo.
        Err(_) => {
            git_ok(dir, &["push", "-q", "-u", "origin", "HEAD"])?;
        }
    }
    Ok(())
}

fn notify_ui(app: &AppHandle) {
    let _ = app.emit(CHANGED_EVENT, ());
}

fn run_sync(app: &AppHandle, dir: &Path, runtime: &Mutex<Runtime>) {
    if let Ok(mut r) = runtime.lock() {
        r.syncing = true;
    }
    notify_ui(app);

    let result = sync(dir);
    if let Err(e) = &result {
        eprintln!("[gitsync] {}: {e}", dir.display());
    }

    if let Ok(mut r) = runtime.lock() {
        r.syncing = false;
        r.error = result.err();
    }
    notify_ui(app);
}

/// Start syncing `dir` if it's a repo root with a remote, replacing any
/// previous folder's sync. Failures are logged rather than surfaced as errors
/// — sync is a background nicety and shouldn't stop a folder from opening.
pub fn start(app: &AppHandle, dir: &Path) {
    stop(app);
    if !is_synced_repo(dir) {
        return notify_ui(app);
    }

    let (tx, rx) = channel::<Msg>();
    let watch_tx = tx.clone();
    let watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            let relevant = matches!(
                event.kind,
                EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
            ) && event.paths.iter().any(|p| !is_ignored(p));
            if relevant {
                let _ = watch_tx.send(Msg::Changed);
            }
        }
    });
    let mut watcher = match watcher {
        Ok(w) => w,
        Err(e) => return eprintln!("[gitsync] could not create watcher: {e}"),
    };
    // Recursive (unlike the UI watcher) so pasted images in `images/` sync too.
    if let Err(e) = watcher.watch(dir, RecursiveMode::Recursive) {
        return eprintln!("[gitsync] could not watch {}: {e}", dir.display());
    }

    let runtime = Arc::new(Mutex::new(Runtime::default()));
    {
        let (app, dir, runtime) = (app.clone(), dir.to_path_buf(), runtime.clone());
        thread::spawn(move || {
            // Catch up on anything that changed while Notable wasn't running.
            run_sync(&app, &dir, &runtime);
            // `recv` errors once `Active` (holding every sender) is dropped.
            while let Ok(msg) = rx.recv() {
                if let Msg::Changed = msg {
                    // Wait for a quiet period, absorbing further changes.
                    loop {
                        match rx.recv_timeout(QUIET_PERIOD) {
                            Ok(Msg::Changed) => continue,
                            Ok(Msg::Now) | Err(RecvTimeoutError::Timeout) => break,
                            Err(RecvTimeoutError::Disconnected) => return,
                        }
                    }
                }
                run_sync(&app, &dir, &runtime);
            }
        });
    }

    if let Ok(mut slot) = app.state::<GitSyncState>().0.lock() {
        *slot = Some(Active {
            dir: dir.to_path_buf(),
            tx,
            runtime,
            _watcher: watcher,
        });
    }
}

/// Stop syncing the current folder, if any.
pub fn stop(app: &AppHandle) {
    if let Ok(mut slot) = app.state::<GitSyncState>().0.lock() {
        *slot = None;
    }
}

/// Changes to git's own files or Finder metadata shouldn't trigger a sync
/// (otherwise our own commits would retrigger it when `.git` is inside).
fn is_ignored(path: &Path) -> bool {
    path.components().any(|c| c.as_os_str() == ".git")
        || path.file_name().is_some_and(|n| n == ".DS_Store")
}

// ---------------------------------------------------------------------------
// status + settings

fn status(app: &AppHandle, dir: &Path) -> SyncStatus {
    let url = if is_repo_root(dir) { origin_url(dir) } else { None };
    let slug = url.as_deref().and_then(github_slug);

    let (last_pushed, pending) = if url.is_some() {
        let last_pushed = git_out(dir, &["log", "-1", "--format=%ct", "@{upstream}"])
            .ok()
            .and_then(|s| s.parse::<u64>().ok())
            .map(|secs| secs * 1000);
        // Without an upstream, nothing has been pushed yet: every commit is pending.
        let pending = git_out(dir, &["rev-list", "--count", "@{upstream}..HEAD"])
            .or_else(|_| git_out(dir, &["rev-list", "--count", "HEAD"]))
            .ok()
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        (last_pushed, pending)
    } else {
        (None, 0)
    };

    let (syncing, error) = app
        .state::<GitSyncState>()
        .0
        .lock()
        .ok()
        .and_then(|slot| {
            let active = slot.as_ref().filter(|a| a.dir == dir)?;
            let r = active.runtime.lock().ok()?;
            Some((r.syncing, r.error.clone()))
        })
        .unwrap_or((false, None));

    SyncStatus {
        web_url: slug.as_ref().map(|s| format!("https://github.com/{s}")),
        repo: slug.or(url),
        syncing,
        error,
        last_pushed,
        pending,
    }
}

/// Create a repo for `dir` whose history lives in the app's data dir. The
/// folder only gets a `.git` gitfile pointing there.
fn init_repo(app: &AppHandle, dir: &Path) -> Result<(), String> {
    let name: String = dir
        .file_name()
        .map(|n| {
            n.to_string_lossy()
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
                .collect()
        })
        .unwrap_or_else(|| "notes".to_string());
    let mut hasher = DefaultHasher::new();
    dir.hash(&mut hasher);
    let repos = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("repos");
    let git_dir = repos.join(format!("{name}-{:08x}.git", hasher.finish() as u32));
    fs::create_dir_all(&repos).map_err(|e| e.to_string())?;

    git_ok(
        dir,
        &["init", "-q", "-b", "main", "--separate-git-dir", &git_dir.to_string_lossy(), "."],
    )?;
    // Keep Finder/trash clutter out of history without adding a .gitignore
    // to the user's notes.
    fs::write(git_dir.join("info").join("exclude"), ".DS_Store\n.trash/\n")
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn git_sync_status(app: AppHandle, dir: String) -> Result<SyncStatus, String> {
    Ok(status(&app, Path::new(&dir)))
}

#[tauri::command]
pub async fn git_sync_now(app: AppHandle) -> Result<(), String> {
    let state = app.state::<GitSyncState>();
    let slot = state.0.lock().map_err(|e| e.to_string())?;
    let active = slot
        .as_ref()
        .ok_or_else(|| "Sync isn't set up for this folder.".to_string())?;
    active.tx.send(Msg::Now).map_err(|e| e.to_string())
}

/// Point `dir` at `repo` (empty to stop syncing), creating a repo if needed,
/// then (re)start sync and return the new status.
#[tauri::command]
pub async fn set_git_repo(app: AppHandle, dir: String, repo: String) -> Result<SyncStatus, String> {
    let dir = PathBuf::from(dir);
    let repo = repo.trim();
    let current = if is_repo_root(&dir) { origin_url(&dir) } else { None };

    if repo.is_empty() {
        // Stop syncing. History stays; only the remote is forgotten.
        if current.is_some() {
            git_ok(&dir, &["remote", "remove", "origin"])?;
        }
    } else {
        let url = normalize_remote(repo)?;
        if current.as_deref() != Some(url.as_str()) {
            if !is_repo_root(&dir) {
                init_repo(&app, &dir)?;
            }
            // Remove + add (rather than set-url) also clears the old remote's
            // tracking branch, so the next sync pushes everything to the new one.
            if current.is_some() {
                git_ok(&dir, &["remote", "remove", "origin"])?;
            }
            git_ok(&dir, &["remote", "add", "origin", &url])?;
        }
    }

    start(&app, &dir);
    Ok(status(&app, &dir))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(dir: &Path, args: &[&str]) {
        git_ok(dir, args).unwrap();
    }

    fn last_subject(remote: &Path) -> String {
        git_out(remote, &["log", "-1", "--format=%s"]).unwrap()
    }

    /// A work tree + local bare "remote" in a fresh temp dir.
    fn setup(tag: &str) -> (PathBuf, PathBuf, PathBuf) {
        let root = std::env::temp_dir().join(format!("notable-gitsync-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let remote = root.join("remote.git");
        let work = root.join("notes");
        fs::create_dir_all(&work).unwrap();
        run(&root, &["init", "-q", "--bare", "-b", "main", remote.to_str().unwrap()]);
        run(&work, &["init", "-q", "-b", "main"]);
        run(&work, &["config", "user.email", "test@example.com"]);
        run(&work, &["config", "user.name", "Test"]);
        run(&work, &["remote", "add", "origin", remote.to_str().unwrap()]);
        (root, remote, work)
    }

    /// Edits get committed with a descriptive message and pushed; a clean
    /// tree is a no-op.
    #[test]
    fn commits_and_pushes_changes() {
        let (root, remote, work) = setup("push");
        fs::write(work.join("a.md"), "first").unwrap();
        run(&work, &["add", "-A"]);
        run(&work, &["commit", "-q", "-m", "init"]);
        run(&work, &["push", "-q", "-u", "origin", "main"]);
        assert!(is_synced_repo(&work));

        fs::write(work.join("a.md"), "edited").unwrap();
        sync(&work).unwrap();
        assert_eq!(last_subject(&remote), "Update a.md");

        fs::write(work.join("b.md"), "new").unwrap();
        fs::remove_file(work.join("a.md")).unwrap();
        sync(&work).unwrap();
        assert_eq!(last_subject(&remote), "Update 2 files");

        sync(&work).unwrap();
        assert_eq!(git_out(&remote, &["rev-list", "--count", "HEAD"]).unwrap(), "3");
        let _ = fs::remove_dir_all(&root);
    }

    /// A repo that has never been pushed sets its upstream on first sync.
    #[test]
    fn first_sync_sets_upstream() {
        let (root, remote, work) = setup("first");
        fs::write(work.join("a.md"), "hello").unwrap();
        sync(&work).unwrap();
        assert_eq!(last_subject(&remote), "Update a.md");
        assert!(git_out(&work, &["rev-parse", "@{upstream}"]).is_ok());
        let _ = fs::remove_dir_all(&root);
    }

    /// Never treat a subfolder of some other repo as syncable.
    #[test]
    fn only_syncs_repo_roots() {
        let (root, _remote, work) = setup("root");
        let sub = work.join("sub");
        fs::create_dir_all(&sub).unwrap();
        assert!(is_synced_repo(&work));
        assert!(!is_synced_repo(&sub));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn parses_github_repos() {
        for input in [
            "saltcod/notable-vault",
            "github.com/saltcod/notable-vault",
            "https://github.com/saltcod/notable-vault",
            "https://github.com/saltcod/notable-vault.git",
            "https://github.com/saltcod/notable-vault/",
            "git@github.com:saltcod/notable-vault.git",
            "ssh://git@github.com/saltcod/notable-vault.git",
        ] {
            assert_eq!(github_slug(input).as_deref(), Some("saltcod/notable-vault"), "{input}");
            assert_eq!(normalize_remote(input).unwrap(), "git@github.com:saltcod/notable-vault.git");
        }
        assert_eq!(github_slug("git@gitlab.com:a/b.git"), None);
        assert_eq!(github_slug("gitlab.com/a"), None);
        assert_eq!(normalize_remote("git@gitlab.com:a/b.git").unwrap(), "git@gitlab.com:a/b.git");
        assert!(normalize_remote("just-a-name").is_err());
        assert!(normalize_remote("").is_err());
    }

    #[test]
    fn ignores_git_internals_and_ds_store() {
        assert!(is_ignored(Path::new("/v/.git/index.lock")));
        assert!(is_ignored(Path::new("/v/.DS_Store")));
        assert!(!is_ignored(Path::new("/v/note.md")));
        assert!(!is_ignored(Path::new("/v/images/x.png")));
    }
}
