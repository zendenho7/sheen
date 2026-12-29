//! Everything written outside the data folder: starting with Windows and the installed
//! copy. All of it belongs to the current user and can be undone.
use crate::win::{call, Call};
use sheen_core::i18n::tr;
use sheen_core::APP;
use sheen_platform::{apps, banners, taskbar, util};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use windows::core::{w, Error, HSTRING};
use windows::Win32::Foundation::E_FAIL;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Registry::HKEY_CURRENT_USER;
use windows::Win32::System::Threading::CREATE_NO_WINDOW;
use windows::Win32::UI::WindowsAndMessaging::*;

type Done = windows::core::Result<()>;

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Task Manager's switch for it.
const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
const REMOVE: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Sheen";

fn exe() -> PathBuf {
    std::env::current_exe().unwrap_or_default()
}
fn wrong(m: impl std::fmt::Display) -> Error {
    Error::new(E_FAIL, m.to_string())
}

pub fn autostart() -> bool {
    let off = util::reg_bytes(HKEY_CURRENT_USER, APPROVED, APP).is_some_and(|b| b.first().is_some_and(|b| b & 1 != 0));
    !off && util::reg_text(HKEY_CURRENT_USER, RUN, APP).is_some()
}
pub fn set_autostart(on: bool) -> Done {
    util::reg_delete(HKEY_CURRENT_USER, APPROVED, APP);
    if on {
        // Without the option a copy that is not installed asks about that.
        let here = if installed() { "" } else { " --here" };
        util::reg_set_text(HKEY_CURRENT_USER, RUN, APP, &format!("\"{}\"{here}", exe().display()))
    } else {
        util::reg_delete(HKEY_CURRENT_USER, RUN, APP);
        Ok(())
    }
}

fn folder(var: &str, rest: &str) -> PathBuf {
    PathBuf::from(std::env::var_os(var).unwrap_or_default()).join(rest)
}
fn home() -> PathBuf {
    folder("LOCALAPPDATA", r"Programs\Sheen")
}
fn copy() -> PathBuf {
    home().join("sheen.exe")
}
/// Whether this is the installed copy.
pub fn installed() -> bool {
    exe() == copy()
}
/// Whether there is one.
pub fn there() -> bool {
    copy().exists()
}
/// Whether this file was only downloaded, so that opening it means: install me. Not while working on it.
pub fn offered() -> bool {
    !cfg!(debug_assertions) && !installed() && ["SHEEN_HOME", "SHEEN_TEST"].iter().all(|v| std::env::var_os(v).is_none())
}
fn shortcut() -> PathBuf {
    folder("APPDATA", r"Microsoft\Windows\Start Menu\Programs\Sheen.lnk")
}

/// The `sheen` command for a terminal, in a folder of the user where Windows looks for commands.
fn command() -> PathBuf {
    folder("LOCALAPPDATA", r"Microsoft\WindowsApps\sheen.cmd")
}
/// A terminal doesn't wait for a program with windows, but a command file does.
const COMMAND: &str = "@\"%LOCALAPPDATA%\\Programs\\Sheen\\sheen.exe\" %*\r\n";

/// Ask the running copy to leave, and wait until its file is free.
fn stop(file: &Path) -> Done {
    call(Call::Quit);
    for _ in 0..60 {
        if !file.exists() || std::fs::OpenOptions::new().write(true).open(file).is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err(wrong(tr("Sheen is still running")))
}

/// Copy this program to the user's programs, with a shortcut and an entry in Installed apps.
pub fn install() -> Done {
    // Shortcuts are written by a COM object.
    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()? };
    let to = copy();
    if !installed() {
        stop(&to)?;
    }
    put()?;
    if !installed() {
        // From now on Windows starts the installed copy, not the downloaded one.
        if util::reg_text(HKEY_CURRENT_USER, RUN, APP).is_some() {
            util::reg_set_text(HKEY_CURRENT_USER, RUN, APP, &format!("\"{}\"", to.display()))?;
        }
        Command::new(&to).spawn().map_err(wrong)?;
    }
    Ok(())
}
/// Install from the running program, which has to end when this is done: the installed copy waits for that, and starts
/// with Windows from then on.
pub fn install_from_here() -> Done {
    put()?;
    let to = copy();
    util::reg_delete(HKEY_CURRENT_USER, APPROVED, APP);
    util::reg_set_text(HKEY_CURRENT_USER, RUN, APP, &format!("\"{}\"", to.display()))?;
    Command::new(&to).args(["--after", &std::process::id().to_string()]).spawn().map(drop).map_err(wrong)
}
/// The file, the shortcut and the entry in Installed apps.
fn put() -> Done {
    let to = copy();
    if !installed() {
        std::fs::create_dir_all(home()).map_err(wrong)?;
        // Written anew, not copied: Windows' mark for downloads would come along, and it would ask at each start.
        std::fs::write(&to, std::fs::read(exe()).map_err(wrong)?).map_err(wrong)?;
    }
    // Without it only `sheen run` is missing.
    if command().parent().is_some_and(Path::is_dir) && !command().exists() {
        let _ = std::fs::write(command(), COMMAND);
    }
    let path = to.to_string_lossy();
    apps::write_link(&shortcut(), &path, "", tr("A shell for Windows 11"))?;
    let size = to.metadata().map(|m| m.len() / 1024).unwrap_or(0) as u32;
    for (k, v) in [
        ("DisplayName", APP),
        ("DisplayVersion", env!("CARGO_PKG_VERSION")),
        ("Publisher", env!("CARGO_PKG_AUTHORS")),
        ("DisplayIcon", &path),
        ("InstallLocation", &home().to_string_lossy()),
        ("UninstallString", &format!("\"{path}\" --uninstall")),
    ] {
        util::reg_set_text(HKEY_CURRENT_USER, REMOVE, k, v)?;
    }
    for (k, v) in [("EstimatedSize", size), ("NoModify", 1), ("NoRepair", 1)] {
        util::reg_set_u32(HKEY_CURRENT_USER, REMOVE, k, v)?;
    }
    Ok(())
}

/// After an update: *Installed apps* in Windows should show the version that is there now.
pub fn refresh() {
    let to = copy();
    if !installed() || util::reg_text(HKEY_CURRENT_USER, REMOVE, "DisplayVersion").is_none() {
        return;
    }
    let size = to.metadata().map(|m| m.len() / 1024).unwrap_or(0) as u32;
    let _ = util::reg_set_text(HKEY_CURRENT_USER, REMOVE, "DisplayVersion", env!("CARGO_PKG_VERSION"));
    let _ = util::reg_set_u32(HKEY_CURRENT_USER, REMOVE, "EstimatedSize", size);
}

/// Undo all of it. Settings and lists are deleted only when the user says so.
pub fn uninstall() -> Done {
    let ask = |text: &str, kind| unsafe { MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(APP), kind | MB_SETFOREGROUND) };
    if ask(tr("Remove Sheen from this computer?"), MB_YESNO | MB_ICONQUESTION) != IDYES {
        return Ok(());
    }
    let to = copy();
    call(Call::Quit);
    std::thread::sleep(Duration::from_millis(1500));
    banners::give_back();
    taskbar::restore();
    set_autostart(false)?;
    let _ = std::fs::remove_file(shortcut());
    if std::fs::read_to_string(command()).is_ok_and(|t| t == COMMAND) {
        let _ = std::fs::remove_file(command());
    }
    crate::update::clean_beside(&to);
    util::reg_delete_tree(HKEY_CURRENT_USER, REMOVE);
    // A folder chosen by a variable may hold more than our files.
    let ours = std::env::var_os("SHEEN_HOME").is_none() && util::data_dir().exists();
    if ours && ask(tr("Delete your settings, notes and lists too?"), MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2) == IDYES {
        let _ = std::fs::remove_dir_all(util::data_dir());
    } else if ours {
        sheen_core::store::forget(&util::data_dir());
    }
    ask(tr("Sheen has been removed."), MB_OK | MB_ICONINFORMATION);
    if exe() == to {
        // A running program cannot delete itself, so a command does it a moment later:
        // this one file, and its folder if nothing else is in it.
        let line = format!("/C ping -n 4 127.0.0.1 >nul & del /q \"{}\" & rmdir \"{}\"", to.display(), home().display());
        Command::new("cmd.exe").raw_arg(line).current_dir(std::env::temp_dir()).creation_flags(CREATE_NO_WINDOW.0).spawn().map_err(wrong)?;
    } else {
        let _ = std::fs::remove_file(&to);
        let _ = std::fs::remove_dir(home());
    }
    Ok(())
}

pub fn failed(e: &Error) {
    if std::env::var_os("SHEEN_TEST").is_some() {
        return eprintln!("{e}");
    }
    unsafe {
        MessageBoxW(None, &HSTRING::from(e.message()), w!("Sheen"), MB_OK | MB_ICONERROR);
    }
}
