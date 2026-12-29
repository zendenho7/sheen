//! The small pictures that programs lay over their own taskbar button: how many messages wait, as Teams, Discord and
//! web apps draw it.
//!
//! `ITaskbarList3` runs inside the program. It looks on the first `Shell_TrayWnd` for the window that keeps the tasks and
//! sends its calls there. The first one is ours (`tray.rs`), so it can name a window of ours. That one reads the pictures and
//! passes everything on, so Explorer's taskbar has them too once it is back. A program may keep the window it found for as
//! long as that lives: what was running before us is heard only after it was started again.
use crate::image::{self, Pixels};
use crate::util::{hwnd, id, text};
use crate::Post;
use std::cell::RefCell;
use std::ffi::c_void;
use std::sync::Arc;
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::System::Memory::{VirtualQuery, MEMORY_BASIC_INFORMATION};
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Clone, Debug, PartialEq)]
pub struct Mark {
    pub hwnd: isize,
    /// What it means, in the words of the program; many say nothing.
    pub text: String,
    pub picture: Arc<Pixels>,
}

const CLASS: PCWSTR = w!("SheenTaskband");
/// `SetOverlayIcon` comes as two messages: the window and the icon, then the window and the words.
const PICTURE: u32 = WM_USER + 79;
const WORDS: u32 = WM_USER + 85;

struct Host {
    marks: Vec<Mark>,
    post: Post<Vec<Mark>>,
    /// Explorer's window for the same.
    real: isize,
}
thread_local!(static HOST: RefCell<Option<Host>> = const { RefCell::new(None) });

/// Returns whether anything is different now.
fn set_picture(marks: &mut Vec<Mark>, hwnd: isize, picture: Option<Pixels>) -> bool {
    let at = marks.iter().position(|m| m.hwnd == hwnd);
    match (at, picture) {
        (Some(i), Some(p)) => {
            let new = *marks[i].picture != p;
            marks[i].picture = p.into();
            new
        }
        (None, Some(p)) => {
            marks.push(Mark { hwnd, text: String::new(), picture: p.into() });
            true
        }
        (Some(i), None) => {
            marks.remove(i);
            true
        }
        (None, None) => false,
    }
}
fn set_words(marks: &mut [Mark], hwnd: isize, words: String) -> bool {
    let Some(m) = marks.iter_mut().find(|m| m.hwnd == hwnd && m.text != words) else { return false };
    m.text = words;
    true
}
fn change(f: impl FnOnce(&mut Vec<Mark>) -> bool) {
    let news = HOST.with_borrow_mut(|h| {
        let h = h.as_mut()?;
        f(&mut h.marks).then(|| (h.post.clone(), h.marks.clone()))
    });
    if let Some((post, marks)) = news {
        post(marks);
    }
}

/// The words lie in memory that the program shares.
unsafe fn words(shared: isize, pid: u32) -> Option<String> {
    let sh = crate::tray::sh_shared()?;
    unsafe {
        let at = (sh.lock)(shared as *mut c_void, pid);
        if at.is_null() {
            return None;
        }
        // Whoever forgot the end of the text does not lead us out of it.
        let mut m = MEMORY_BASIC_INFORMATION::default();
        let known = VirtualQuery(Some(at), &mut m, size_of::<MEMORY_BASIC_INFORMATION>()) != 0;
        let room = if known { (m.BaseAddress as usize + m.RegionSize).saturating_sub(at as usize) / 2 } else { 0 };
        let out = text(std::slice::from_raw_parts(at as *const u16, room.min(200)));
        let _ = (sh.unlock)(at);
        Some(out.trim().to_string())
    }
}

unsafe extern "system" fn proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe {
        if m < WM_USER && m != WM_COPYDATA {
            return DefWindowProcW(h, m, w, l);
        }
        let owner = w.0 as isize;
        // While the program waits for the answer, its icon and its words are there for sure.
        match m {
            PICTURE => {
                let p = (l.0 != 0).then(|| image::from_hicon(HICON(l.0 as _))).flatten();
                change(|marks| set_picture(marks, owner, p));
            }
            WORDS => {
                let said = if l.0 == 0 { None } else { words(l.0, crate::wins::pid(hwnd(owner))) };
                change(|marks| set_words(marks, owner, said.unwrap_or_default()));
            }
            _ => {}
        }
        let real = HOST.with_borrow(|h| h.as_ref().map_or(0, |h| h.real));
        if real == 0 {
            return LRESULT(0);
        }
        if !InSendMessage().as_bool() {
            let _ = PostMessageW(Some(hwnd(real)), m, w, l);
            return LRESULT(0);
        }
        let mut out = 0usize;
        SendMessageTimeoutW(hwnd(real), m, w, l, SMTO_ABORTIFHUNG | SMTO_NOTIMEOUTIFNOTHUNG, 1500, Some(&mut out));
        LRESULT(out as isize)
    }
}

/// Make the window, on the thread that calls. It is no window of the desktop, so what goes to all windows does not reach it.
pub(crate) unsafe fn open(module: HINSTANCE, post: Post<Vec<Mark>>) -> isize {
    unsafe {
        let wc = WNDCLASSW { lpfnWndProc: Some(proc), hInstance: module, lpszClassName: CLASS, ..Default::default() };
        RegisterClassW(&wc);
        let Ok(h) = CreateWindowExW(Default::default(), CLASS, None, Default::default(), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(module), None) else { return 0 };
        HOST.set(Some(Host { marks: vec![], post, real: 0 }));
        id(h)
    }
}
/// Where to pass things on to. Also forgets the marks of windows that are gone.
pub(crate) fn follow(real: isize) {
    HOST.with_borrow_mut(|h| {
        if let Some(h) = h {
            h.real = real;
        }
    });
    change(|marks| {
        let n = marks.len();
        marks.retain(|m| unsafe { IsWindow(Some(hwnd(m.hwnd))) }.as_bool());
        n != marks.len()
    });
}
/// Programs that kept it look for Explorer's with their next call.
pub(crate) unsafe fn close(h: isize, module: HINSTANCE) {
    HOST.set(None);
    unsafe {
        if h != 0 {
            let _ = DestroyWindow(hwnd(h));
        }
        let _ = UnregisterClassW(CLASS, Some(module));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_mark_comes_changes_and_goes() {
        let pic = |v: u8| Some(Pixels { w: 1, h: 1, bgra: vec![v; 4] });
        let mut m = vec![];
        assert!(!set_words(&mut m, 7, "3 unread".into()), "words alone are no mark");
        assert!(set_picture(&mut m, 7, pic(1)));
        assert!(set_words(&mut m, 7, "3 unread".into()));
        assert!(!set_words(&mut m, 7, "3 unread".into()), "the same again is no news");
        assert!(!set_picture(&mut m, 7, pic(1)));
        assert!(set_picture(&mut m, 7, pic(2)));
        assert_eq!((m.len(), m[0].text.as_str()), (1, "3 unread"));
        assert!(!set_picture(&mut m, 8, None), "another window never had one");
        assert!(set_picture(&mut m, 7, None) && m.is_empty());
    }
}
