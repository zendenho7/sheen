//! The helper as a program, for the GNOME extension: one line of JSON for each `News` on standard output, one for each
//! `Ask` on standard input. It ends when that closes, so it never outlives the dock that started it.
use sheen_helper::{feed::Ask, Helper};
use std::io::{BufRead, Write};
use std::path::PathBuf;

fn main() {
    let data = std::env::var_os("XDG_DATA_HOME").or(std::env::var_os("LOCALAPPDATA")).map(PathBuf::from);
    let Some(data) = data.or(std::env::home_dir().map(|home| home.join(".local/share"))) else {
        eprintln!("This account has no home folder to keep the key in.");
        std::process::exit(1);
    };
    let helper = Helper::start(data.join("sheen"), |news| {
        if let Ok(line) = serde_json::to_string(&news) {
            // Nobody listens any more: the input closes too, and that ends the program.
            let _ = writeln!(std::io::stdout().lock(), "{line}");
        }
    });
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        match serde_json::from_str::<Ask>(&line) {
            Ok(ask) => helper.ask(ask),
            Err(e) => eprintln!("Not something to ask: {e}"),
        }
    }
}
