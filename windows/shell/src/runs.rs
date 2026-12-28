//! Long commands: what `sheen run` started in a terminal and that has not ended. As on Ubuntu, see `runs.js` there.
//!
//! Each tells its beginning and end in a small file, so nothing is missed while the shell itself starts anew.
use crate::app::App;
use crate::state::Running;
use crate::views::topic;
use serde_json::{json, Value};
use sheen_core::i18n::{span, tr};
use sheen_platform::util;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use windows::core::BOOL;
use windows::Win32::System::Console::{AttachConsole, SetConsoleCtrlHandler, ATTACH_PARENT_PROCESS};

/// An end that is older is no news, and one that came sooner needs none: whoever began it still looks. In seconds.
const OLD: i64 = 3600;
const SHORT: i64 = 5;

fn folder() -> PathBuf {
    util::data_dir().join("runs")
}

/// What follows `run` on a command line, as it was typed: `cmd` reads its quotes, not this program.
fn typed(line: &str) -> &str {
    let line = line.trim_start();
    let rest = match line.strip_prefix('"') {
        Some(l) => l.split_once('"').map_or("", |p| p.1),
        None => line.split_once(' ').map_or("", |p| p.1),
    };
    rest.trim_start().strip_prefix("run").unwrap_or("").trim()
}

/// What the island calls it: the program and what it was told to do, without paths, options and values, which can be secret.
fn title(line: &str) -> String {
    let (program, rest) = match line.strip_prefix('"').and_then(|l| l.split_once('"')) {
        Some(p) => p,
        None => line.split_once(' ').unwrap_or((line, "")),
    };
    let told = rest.split_whitespace().take(2).take_while(|w| !w.starts_with('-') && !w.contains(['/', '\\', '=', '"', ':', '&', '|', '>']) && w.chars().count() <= 20);
    [util::file_stem(program).as_str()].into_iter().chain(told).collect::<Vec<_>>().join(" ")
}

/// Ctrl+C is for the command, which decides what it means. This one stays to tell the end.
unsafe extern "system" fn stay(_: u32) -> BOOL {
    true.into()
}

/// `sheen run`: runs it in the terminal this was started from. Returns its exit code.
pub fn run() -> i32 {
    let line = unsafe { windows::Win32::System::Environment::GetCommandLineW().to_string() }.unwrap_or_default();
    let line = typed(&line);
    if line.is_empty() {
        eprintln!("sheen run <command>");
        return 2;
    }
    unsafe {
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
        let _ = SetConsoleCtrlHandler(Some(stay), true);
    }
    let mut child = match Command::new("cmd.exe").raw_arg(format!("/d /s /c \"{line}\"")).spawn() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("sheen: {e}");
            return 127;
        }
    };
    let file = folder().join(format!("{}.json", std::process::id()));
    let mut told = json!({ "name": title(line), "pid": std::process::id(), "began": util::now() });
    let tell = |v: &Value| std::fs::create_dir_all(folder()).and_then(|()| sheen_core::store::write_atomic(&file, v.to_string().as_bytes()));
    let _ = tell(&told);
    let code = child.wait().ok().and_then(|s| s.code()).unwrap_or(1);
    (told["ended"], told["code"]) = (json!(util::now()), json!(code));
    let _ = tell(&told);
    code
}

struct Ended {
    name: String,
    took: i64,
    good: bool,
}
/// Reads the files, and removes those of commands that are over. Times are in UTC.
fn look(folder: &Path, now: i64, alive: impl Fn(u32) -> bool) -> (Vec<Running>, Vec<Ended>) {
    let (mut list, mut over) = (vec![], vec![]);
    for f in std::fs::read_dir(folder).into_iter().flatten().flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "json")) {
        let Some(v) = std::fs::read(&f).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else { continue };
        let (name, began, ended) = (v["name"].as_str().unwrap_or("").to_string(), v["began"].as_i64().unwrap_or(now), v["ended"].as_i64());
        if ended.is_none() && alive(v["pid"].as_u64().unwrap_or(0) as u32) {
            list.push(Running { name, began });
            continue;
        }
        let _ = std::fs::remove_file(&f);
        if let Some(ended) = ended.filter(|t| now - t < OLD) {
            over.push(Ended { name, took: (ended - began).max(0), good: v["code"] == 0 });
        }
    }
    list.sort_by_key(|r| r.began);
    (list, over)
}

impl App {
    pub fn look_at_runs(&mut self) {
        let (mut list, over) = look(&folder(), util::now(), |pid| !crate::guard::ended(pid, std::time::Duration::ZERO));
        list.iter_mut().for_each(|r| r.began = util::to_local(r.began));
        if list != self.st.runs {
            self.st.runs = list;
            self.dirty |= topic::PILL;
        }
        for e in over.into_iter().filter(|e| e.took >= SHORT) {
            if self.st.cfg.alerts.runs && !self.quiet() {
                self.say(&e.name, &format!("{} · {}", if e.good { tr("Done") } else { tr("That did not work") }, span(e.took)));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_stays_as_it_was_typed() {
        assert_eq!(typed(r#""C:\Program Files\sheen.exe"  run git commit -m "a  b""#), r#"git commit -m "a  b""#);
        assert_eq!(typed("sheen run npm test"), "npm test");
        assert_eq!((typed("sheen run"), typed("sheen")), ("", ""));
    }
    #[test]
    fn its_name_tells_no_secrets() {
        for (line, name) in [
            ("cargo build --release", "cargo build"),
            (r#""C:\Program Files\nodejs\npm.cmd" run test:all"#, "npm run"),
            ("curl -H token", "curl"),
            ("tool KEY=secret", "tool"),
            ("npm test && del x", "npm test"),
        ] {
            assert_eq!(title(line), name);
        }
    }
    #[test]
    fn an_end_is_told_once() {
        let dir = std::env::temp_dir().join(format!("sheen-runs-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let put = |n: u32, v: Value| std::fs::write(dir.join(format!("{n}.json")), v.to_string()).unwrap();
        put(1, json!({ "name": "npm test", "pid": 1, "began": 90 }));
        put(2, json!({ "name": "make", "pid": 2, "began": 10, "ended": 70, "code": 2 }));
        put(3, json!({ "name": "gone", "pid": 3, "began": 10 }));
        let (list, over) = look(&dir, 100, |pid| pid == 1);
        assert_eq!(list, [Running { name: "npm test".into(), began: 90 }]);
        assert_eq!(over.iter().map(|e| (e.name.as_str(), e.took, e.good)).collect::<Vec<_>>(), [("make", 60, false)]);
        assert!(look(&dir, 100, |_| true).1.is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
