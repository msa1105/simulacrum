//! Compiles the TypeScript page code in web/ so the binary can carry it.
use std::{env, process::Command};

fn main() {
    println!("cargo:rerun-if-changed=web");
    println!("cargo:rerun-if-changed=tsconfig.json");
    let out = env::var("OUT_DIR").unwrap();
    let status = Command::new(if cfg!(windows) { r"node_modules\.bin\tsc.cmd" } else { "node_modules/.bin/tsc" })
        .args(["--outDir", &out])
        .status()
        .expect("TypeScript is missing: run `npm install` once in this folder");
    assert!(status.success(), "TypeScript found errors, listed above");
}
