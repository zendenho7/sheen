//! What a browser is getting. It writes into a file of its own in the downloads folder and gives it its name at the
//! end, so the folder tells what arrives and what is here. How much it will be browsers keep to themselves.
use crate::apps::known_dir;
use crate::util::thread;
use crate::Post;
use sheen_core::arriving::{arriving, title};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};
use windows::core::HSTRING;
use windows::Win32::Foundation::WAIT_FAILED;
use windows::Win32::Storage::FileSystem::{FindFirstChangeNotificationW, FindNextChangeNotification, FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_SIZE};
use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
use windows::Win32::UI::Shell::FOLDERID_Downloads;

/// How long one lasts before it is told, and how long it may rest until it counts as given up.
const SOON: Duration = Duration::from_millis(1500);
const RESTS: Duration = Duration::from_secs(20);

#[derive(Clone, Debug, PartialEq)]
pub struct Download {
    /// None while the browser keeps it to itself.
    pub name: Option<String>,
    pub got: u64,
    /// Bytes a second.
    pub speed: u64,
}
#[derive(Clone, Debug, PartialEq)]
pub enum Told {
    /// Those that arrive now.
    Coming(Vec<Download>),
    /// One is here.
    Here(PathBuf, u64),
}

struct Part {
    made: Option<SystemTime>,
    began: Instant,
    grew: Instant,
    got: u64,
    speed: f64,
    told: bool,
}

#[derive(Default)]
struct Folder {
    parts: HashMap<String, Part>,
    /// Files that were there before, or that nobody works on any more.
    old: HashMap<String, u64>,
}
impl Folder {
    /// Looks into the folder, and says what is here since the last time.
    fn look(&mut self, dir: &Path, now: Instant) -> Vec<(PathBuf, u64)> {
        let mut there = vec![];
        for f in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let Some(name) = f.file_name().to_str().filter(|n| arriving(n)).map(String::from) else { continue };
            // Of a file that is being written the folder itself knows only an old size.
            let Ok(m) = std::fs::metadata(f.path()) else { continue };
            there.push(name.clone());
            if self.old.get(&name) == Some(&m.len()) {
                continue;
            }
            self.old.remove(&name);
            let p = self.parts.entry(name).or_insert(Part { made: m.created().ok(), began: now, grew: now, got: 0, speed: 0.0, told: false });
            if m.len() > p.got {
                let new = (m.len() - p.got) as f64 / now.duration_since(p.grew).as_secs_f64().max(0.5);
                p.speed = if p.speed > 0.0 { p.speed * 0.8 + new * 0.2 } else { new };
                (p.got, p.grew) = (m.len(), now);
            }
        }
        let gone: Vec<String> = self.parts.keys().filter(|n| !there.contains(n)).cloned().collect();
        let mut here = vec![];
        for name in gone {
            let Some(p) = self.parts.remove(&name) else { continue };
            // Chrome gives it its name once it knows where it goes, and again at the end: a renamed file keeps its birthday.
            if let Some(next) = self.parts.values_mut().find(|q| q.made.is_some() && q.made == p.made) {
                (next.began, next.told, next.speed) = (p.began, p.told, p.speed);
            } else if let Some(path) = Some(p.told).filter(|t| *t).and_then(|_| found(dir, &name, &p)) {
                here.push((path, p.got));
            }
        }
        let rested: Vec<String> = self.parts.iter().filter(|(_, p)| now.duration_since(p.grew) > RESTS).map(|(n, _)| n.clone()).collect();
        for name in rested {
            if let Some(p) = self.parts.remove(&name) {
                self.old.insert(name, p.got);
            }
        }
        self.old.retain(|n, _| there.contains(n));
        here
    }
    fn coming(&mut self, now: Instant) -> Vec<Download> {
        let mut all: Vec<_> = self.parts.iter_mut().filter(|(_, p)| p.got > 0 && now.duration_since(p.began) >= SOON).collect();
        all.sort_by_key(|(_, p)| p.began);
        all.into_iter()
            .map(|(name, p)| {
                p.told = true;
                Download { name: title(name), got: p.got, speed: p.speed as u64 }
            })
            .collect()
    }
}

/// The file it has become, unless it was given up.
fn found(dir: &Path, name: &str, p: &Part) -> Option<PathBuf> {
    let whole = |path: &Path| std::fs::metadata(path).is_ok_and(|m| m.is_file() && m.len() >= p.got);
    if let Some(path) = title(name).map(|t| dir.join(t)).filter(|f| whole(f)) {
        return Some(path);
    }
    let same = |f: &std::fs::DirEntry| f.metadata().ok().and_then(|m| m.created().ok()) == p.made;
    let mut files = std::fs::read_dir(dir).ok()?.flatten().filter(|f| !f.file_name().to_str().is_some_and(arriving));
    files.find(|f| p.made.is_some() && same(f)).map(|f| f.path()).filter(|f| whole(f))
}

/// Sleeps while nothing arrives.
pub fn watch(post: Post<Told>) {
    let Some(dir) = known_dir(&FOLDERID_Downloads) else { return };
    thread("downloads", move || {
        let Ok(changes) = (unsafe { FindFirstChangeNotificationW(&HSTRING::from(dir.as_os_str()), false, FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_SIZE) }) else { return };
        let mut folder = Folder::default();
        // What lies there already is not arriving now, or it will grow.
        folder.look(&dir, Instant::now());
        folder.old = folder.parts.drain().map(|(n, p)| (n, p.got)).collect();
        let mut last = vec![];
        loop {
            let woken = unsafe { WaitForSingleObject(changes, if folder.parts.is_empty() { INFINITE } else { 1000 }) };
            if woken == WAIT_FAILED || unsafe { FindNextChangeNotification(changes) }.is_err() {
                return;
            }
            // A file that grows says so often.
            std::thread::sleep(Duration::from_millis(250));
            let now = Instant::now();
            for (path, size) in folder.look(&dir, now) {
                post(Told::Here(path, size));
            }
            let coming = folder.coming(now);
            if coming != last {
                last = coming.clone();
                post(Told::Coming(coming));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_file_is_told_while_it_grows_and_when_it_is_here() {
        let dir = std::env::temp_dir().join(format!("sheen-downloads-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (at, start) = (|name: &str| dir.join(name), Instant::now());
        let after = |s: u64| start + Duration::from_secs(s);
        let mut f = Folder::default();
        std::fs::write(at("Unconfirmed 7.crdownload"), [0; 10]).unwrap();
        assert!(f.look(&dir, after(0)).is_empty());
        assert!(f.coming(after(0)).is_empty(), "too soon to be worth a word");
        std::fs::write(at("Unconfirmed 7.crdownload"), [0; 50]).unwrap();
        f.look(&dir, after(2));
        assert_eq!(f.coming(after(2)).iter().map(|d| (d.name.clone(), d.got)).collect::<Vec<_>>(), [(None, 50)]);
        std::fs::rename(at("Unconfirmed 7.crdownload"), at("tide.zip")).unwrap();
        assert_eq!(f.look(&dir, after(3)), [(at("tide.zip"), 50)]);
        assert!(f.coming(after(3)).is_empty());
        // One that was given up is no news. Windows gives files that are made at once the same birthday.
        std::thread::sleep(Duration::from_millis(50));
        std::fs::write(at("film.mp4.part"), [0; 9]).unwrap();
        f.look(&dir, after(4));
        assert_eq!(f.coming(after(6))[0].name.as_deref(), Some("film.mp4"));
        std::fs::remove_file(at("film.mp4.part")).unwrap();
        assert!(f.look(&dir, after(7)).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
