//! Spelling suggestions from macOS's NSSpellChecker. WKWebView's own context
//! menu doesn't offer replacements, so the frontend draws a menu and asks us.

use serde::Serialize;

#[derive(Serialize)]
pub struct SpellResult {
    pub misspelled: bool,
    pub suggestions: Vec<String>,
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub fn spell_check(word: String) -> SpellResult {
    use objc2_app_kit::NSSpellChecker;
    use objc2_foundation::{NSRange, NSString};

    let ns = NSString::from_str(&word);
    let checker = NSSpellChecker::sharedSpellChecker();
    let range = checker.checkSpellingOfString_startingAt(&ns, 0);
    // NSNotFound == NSIntegerMax means the word is spelled correctly.
    if range.location == isize::MAX as usize || range.length == 0 {
        return SpellResult { misspelled: false, suggestions: vec![] };
    }
    let full = NSRange::new(0, ns.length());
    let guesses = checker.guessesForWordRange_inString_language_inSpellDocumentWithTag(
        full, &ns, None, 0,
    );
    let suggestions = guesses
        .map(|g| g.iter().map(|s| s.to_string()).collect())
        .unwrap_or_default();
    SpellResult { misspelled: true, suggestions }
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub fn spell_learn(word: String) {
    use objc2_app_kit::NSSpellChecker;
    use objc2_foundation::NSString;
    NSSpellChecker::sharedSpellChecker().learnWord(&NSString::from_str(&word));
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn spell_check(_word: String) -> SpellResult {
    SpellResult { misspelled: false, suggestions: vec![] }
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn spell_learn(_word: String) {}
