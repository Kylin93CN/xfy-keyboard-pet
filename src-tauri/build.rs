fn main() {
    println!("cargo:rerun-if-changed=../renderer");
    println!("cargo:rerun-if-changed=../assets");
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build();
}
