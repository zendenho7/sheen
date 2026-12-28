//! What the dock knows of Starling, Perch and Roost, and what it can ask of them.
//!
//! The Windows shell uses this as a library; on Linux the program beside it passes it on to the GNOME extension, so that
//! no connection and no key is in the desktop's own process. Start at [`Helper`]; `feed.rs` has all that goes in and out.
pub mod feed;
mod perch;
#[cfg(unix)]
mod roost;
mod sight;
mod socket;
mod starling;

use feed::{Ask, News};
use sight::Sight;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{sync_channel, SyncSender};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub(crate) type Tell = Arc<dyn Fn(News) + Send + Sync>;

/// Asks under way at one time. More than a person can press means that something is wrong.
const MOST_ASKS: usize = 8;

/// Follows the three programs from [`Helper::start`] until it is dropped.
pub struct Helper {
    tell: Tell,
    sight: Arc<Sight>,
    starling: Arc<starling::Home>,
    paired: SyncSender<()>,
    asks: Arc<AtomicUsize>,
}

impl Helper {
    /// Begins, with a thread for each program. `folder` is where the key for Starling is kept. `tell` is called from
    /// those threads, with the whole state of one program each time it changes.
    pub fn start(folder: PathBuf, tell: impl Fn(News) + Send + Sync + 'static) -> Self {
        let (tell, sight): (Tell, _) = (Arc::new(tell), Arc::new(Sight::default()));
        let starling = Arc::new(starling::Home::new(folder));
        let (paired, new_pass) = sync_channel(1);
        let (home, told) = (starling.clone(), tell.clone());
        spawn("starling", move || starling::follow(home, told, new_pass));
        let (seen, told) = (sight.clone(), tell.clone());
        spawn("perch", move || perch::follow(&seen, &told));
        #[cfg(unix)]
        {
            let (seen, told) = (sight.clone(), tell.clone());
            spawn("roost", move || roost::follow(&seen, &told));
        }
        Self { tell, sight, starling, paired, asks: Arc::default() }
    }

    /// Does what the dock asks, without waiting for it. What comes of it shows in the state; [`News::Failed`] says why
    /// it could not be done.
    pub fn ask(&self, ask: Ask) {
        if let Ask::Look { on } = ask {
            return self.sight.set(on);
        }
        if self.asks.fetch_add(1, Ordering::SeqCst) >= MOST_ASKS {
            self.asks.fetch_sub(1, Ordering::SeqCst);
            return (self.tell)(News::Failed { ask: ask.name(), text: "Too much is under way. Try again in a moment.".into() });
        }
        let (tell, starling, sight, paired, asks) = (self.tell.clone(), self.starling.clone(), self.sight.clone(), self.paired.clone(), self.asks.clone());
        spawn("ask", move || {
            let name = ask.name();
            let done = match ask {
                Ask::Look { .. } => Ok(()),
                Ask::Pair { link } => starling.pair(&link).map(|()| {
                    let _ = paired.try_send(());
                }),
                Ask::Answer { agent, request, generation, reply } => starling.answer(&agent, &request, generation, &reply),
                Ask::Begin { folder, task } => starling.begin(&folder, &task),
                Ask::Open { agent } => starling.show(&agent),
                Ask::Serve { model, on } => perch::serve(&model, on),
                #[cfg(unix)]
                Ask::Mode { name } => roost::switch(&name),
                #[cfg(not(unix))]
                Ask::Mode { .. } => Err("Roost only runs on Linux.".into()),
            };
            sight.nudge();
            if let Err(text) = done {
                tell(News::Failed { ask: name, text });
            }
            asks.fetch_sub(1, Ordering::SeqCst);
        });
    }
}

impl Drop for Helper {
    fn drop(&mut self) {
        self.sight.end();
    }
}

fn spawn(name: &str, work: impl FnOnce() + Send + 'static) {
    // A computer that can't start a thread has other troubles; the dock then shows that tile as connecting.
    let _ = std::thread::Builder::new().name(format!("sheen-{name}")).spawn(work);
}

/// Unix milliseconds.
pub(crate) fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

/// Where a program is: on the path, or where the three programs install themselves.
pub(crate) fn program(name: &str) -> Option<PathBuf> {
    let name = format!("{name}{}", std::env::consts::EXE_SUFFIX);
    let path = std::env::var_os("PATH").unwrap_or_default();
    let own = std::env::home_dir().map(|home| home.join(".local/bin"));
    std::env::split_paths(&path).chain(own).map(|folder| folder.join(&name)).find(|p| p.is_file())
}

/// Windows would open a black window for a moment for each program of the command line.
fn no_console(_command: &mut Command) {
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(_command, 0x0800_0000);
}

/// Starts a program that shows something to the person, and leaves it alone.
pub(crate) fn launch(program: PathBuf, args: &[&str]) -> Result<(), String> {
    let mut command = Command::new(&program);
    command.args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    no_console(&mut command);
    let mut child = command.spawn().map_err(|e| format!("{} could not be started: {e}.", program.display()))?;
    spawn("launched", move || drop(child.wait()));
    Ok(())
}

/// Runs a program that ends by itself and says little. Gives what it printed, or why it failed.
pub(crate) fn run(program: PathBuf, args: &[&str], within: Duration) -> Result<String, String> {
    let name = program.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let mut command = Command::new(program);
    command.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    no_console(&mut command);
    let mut child = command.spawn().map_err(|e| format!("{name} could not be started: {e}."))?;
    let start = Instant::now();
    while child.try_wait().map_err(|e| e.to_string())?.is_none() {
        if start.elapsed() > within {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!("{name} took too long."));
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).trim().to_string();
    match out.status.success() {
        true => Ok(text(&out.stdout)),
        false => Err([text(&out.stderr), text(&out.stdout)].into_iter().find(|t| !t.is_empty()).unwrap_or(format!("{name} failed."))),
    }
}
