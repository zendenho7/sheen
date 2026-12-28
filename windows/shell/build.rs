//! Gives the program its icon, its manifest and what Explorer says about it.
fn main() {
    println!("cargo:rerun-if-changed=res");
    let mut r = winresource::WindowsResource::new();
    r.set_icon("res/sheen.ico")
        .set_manifest_file("res/sheen.manifest")
        .set("ProductName", "Sheen")
        .set("FileDescription", "Sheen")
        .set("CompanyName", "Ho Shu Hng")
        .set("OriginalFilename", "sheen.exe")
        .set("InternalName", "sheen")
        .set("LegalCopyright", "Ho Shu Hng and Smooth contributors, GPL-3.0");
    if let Err(e) = r.compile() {
        // The program works without it, for those who build without the resource compiler.
        println!("cargo:warning=no icon: {e}");
    }
}
