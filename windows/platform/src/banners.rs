//! The banners that Windows draws for each notification, switched off while the pill tells the same.
//!
//! It is the switch that Windows has for each program under Settings, Notifications, Show banners; everything still
//! arrives. As with the taskbar, what was set before is written to a file first, and as long as that names a program
//! it is ours to give back: on exit, by the guard process, or on the next start. The rules are in `core/banners.rs`.
use crate::util::{data_dir, reg_delete, reg_keys, reg_set_u32, reg_u32};
use sheen_core::banners::Banners;
use sheen_core::store;
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use windows::Win32::System::Registry::HKEY_CURRENT_USER;

const SETTINGS: &str = r"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings";
const SHOW: &str = "ShowBanner";

/// One at a time, and none after they were given back for good.
static OVER: Mutex<bool> = Mutex::new(false);

fn note() -> PathBuf {
    data_dir().join("banners.json")
}
fn key(id: &str) -> String {
    format!(r"{SETTINGS}\{id}")
}
fn now(id: &str) -> Option<u32> {
    reg_u32(HKEY_CURRENT_USER, &key(id), SHOW)
}

/// Switch them off for every program that Windows knows, and for `senders`.
pub fn silence(senders: impl IntoIterator<Item = String>) {
    let over = OVER.lock().unwrap_or_else(PoisonError::into_inner);
    if *over {
        return;
    }
    let mut b: Banners = store::load(&note());
    // The ids of programs without a package are paths, and only the first folder of those is a key here.
    let known = reg_keys(HKEY_CURRENT_USER, SETTINGS).into_iter().filter(|k| !k.starts_with('{'));
    let off = b.silence(known.chain(senders), now);
    // Nothing is changed that could not be undone.
    if off.is_empty() || store::save(&note(), &b).is_err() {
        return;
    }
    for id in off {
        let _ = reg_set_u32(HKEY_CURRENT_USER, &key(&id), SHOW, 0);
    }
}
/// This program calls or wakes the user, and its banner has the buttons for that: it is shown again, from now on.
pub fn loud(id: &str) {
    let _one = OVER.lock().unwrap_or_else(PoisonError::into_inner);
    let mut b: Banners = store::load(&note());
    if b.loud(id) {
        put_back(&mut b, Some(id));
    }
}
/// Switch them on again where we have switched them off. Safe to call at any time, from any process.
pub fn give_back() {
    let _one = OVER.lock().unwrap_or_else(PoisonError::into_inner);
    restore();
}
/// The same when the program is about to end: a thread that is still at it changes nothing any more.
pub fn give_back_for_good() {
    *OVER.lock().unwrap_or_else(PoisonError::into_inner) = true;
    restore();
}
fn restore() {
    if !note().exists() {
        return;
    }
    let mut b: Banners = store::load(&note());
    if b.any() {
        put_back(&mut b, None);
    }
}
fn put_back(b: &mut Banners, only: Option<&str>) {
    for (id, was) in b.give_back(only, now) {
        match was {
            Some(v) => drop(reg_set_u32(HKEY_CURRENT_USER, &key(&id), SHOW, v)),
            None => reg_delete(HKEY_CURRENT_USER, &key(&id), SHOW),
        }
    }
    // Last: whoever is ended before this leaves something to go by.
    let _ = store::save(&note(), b);
}
