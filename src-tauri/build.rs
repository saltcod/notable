use std::{env, fs, path::Path, process::Command};

fn main() {
    build_titler();
    tauri_build::build()
}

/// Compile the Swift title helper to where `bundle.externalBin` expects it.
/// Must run before `tauri_build`, which checks that the file exists.
fn build_titler() {
    let src = "titler/main.swift";
    println!("cargo:rerun-if-changed={src}");

    let target = env::var("TARGET").unwrap();
    if !target.ends_with("apple-darwin") {
        return;
    }
    let arch = if target.starts_with("aarch64") { "arm64" } else { "x86_64" };
    fs::create_dir_all("binaries").unwrap();
    let out = Path::new("binaries").join(format!("notable-titler-{target}"));

    // An old deployment target weak-links FoundationModels, so the app still
    // launches on Macs that don't have it.
    let status = Command::new("swiftc")
        .args(["-O", "-target", &format!("{arch}-apple-macosx11.0"), src, "-o"])
        .arg(&out)
        .status()
        .expect("failed to run swiftc (install Xcode command line tools)");
    assert!(status.success(), "compiling {src} failed");
}
