//! Roost: the modes of this computer, and how busy it is.
//!
//! Anybody on this account may look over its socket. Switching is only for its own command, `roost mode`, which
//! refuses when an agent started it. Roost says nothing unasked, so it is asked again while the dock is seen.
use crate::feed::{Link, Mode, News, Roost};
use crate::sight::Sight;
use crate::Tell;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::time::Duration;

const EVERY: Duration = Duration::from_secs(2);
const WITHIN: Duration = Duration::from_secs(5);
const LONGEST: u64 = 8 << 20;

pub(crate) fn follow(sight: &Sight, tell: &Tell) {
    let mut last = None;
    while sight.wait() {
        let shown = look().unwrap_or(Roost { link: Link::Away, ..Default::default() });
        if last.as_ref() != Some(&shown) {
            tell(News::Roost(shown.clone()));
            last = Some(shown);
        }
        sight.rest(EVERY);
    }
}

pub(crate) fn switch(mode: &str) -> Result<(), String> {
    // A name that looks like an option is none of Roost's modes.
    if mode.is_empty() || mode.starts_with('-') {
        return Err("Roost has no such mode.".into());
    }
    let program = crate::program("roost").ok_or("Roost isn't on this computer.")?;
    crate::run(program, &["mode", mode], Duration::from_secs(60)).map(|_| ())
}

fn look() -> Option<Roost> {
    let socket = PathBuf::from(std::env::var_os("XDG_RUNTIME_DIR")?).join("roost.sock");
    let line = UnixStream::connect(socket).ok()?;
    line.set_read_timeout(Some(WITHIN)).ok()?;
    line.set_write_timeout(Some(WITHIN)).ok()?;
    let mut line = BufReader::new(line);
    let mut ask = |question: Value| -> Option<Value> {
        line.get_mut().write_all(format!("{question}\n").as_bytes()).ok()?;
        let mut answer = String::new();
        line.by_ref().take(LONGEST).read_line(&mut answer).ok()?;
        serde_json::from_str(&answer).ok()
    };
    // Its history would come along; only what is newer than now does not.
    let live = ask(json!({"op": "live", "since": crate::now() / 1000}))?;
    Some(show(&live, &ask(json!({"op": "settings"}))?))
}

fn show(live: &Value, settings: &Value) -> Roost {
    let number = |key: &str| live[key].as_f64().unwrap_or(0.0).round();
    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    let modes = settings["modes"].as_array().into_iter().flatten();
    let modes = modes.map(|m| Mode { name: text(&m["name"]), about: text(&m["about"]), on: m["on"] == true }).collect();
    Roost { link: Link::Up, modes, load: number("cpu"), celsius: number("heat"), memory: number("mem"), memory_total: number("mem_total") }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_shows_the_modes_and_how_busy_the_computer_is() {
        let live = json!({"cpu": 8.262, "heat": 73.0, "mem": 31232, "mem_total": 123904, "apps": []});
        let settings = json!({"modes": [{"name": "Night", "about": "Quiet", "on": true, "own": false}], "pages": []});
        let night = Mode { name: "Night".into(), about: "Quiet".into(), on: true };
        assert_eq!(show(&live, &settings), Roost { link: Link::Up, modes: vec![night], load: 8.0, celsius: 73.0, memory: 31232.0, memory_total: 123904.0 });
    }

    #[test]
    fn no_mode_can_pass_as_an_option() {
        assert!(switch("--help").is_err() && switch("").is_err());
    }
}
