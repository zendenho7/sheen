//! A live picture of another window as a visual of our own tree, for the glass to look through.
//!
//! The documented picture (`DwmRegisterThumbnail`) is drawn by Windows over the whole window. So this uses two undocumented doors,
//! which a Windows update may close: a function of dwmapi known only by its number, and a compositor that is a DirectComposition
//! device too. Where either is missing there is no picture, and the glass shows the plain blur.
//!
//! From [Lumbak](https://github.com/Joansitoh/lumbak), copyright (c) 2026 Joansitoh and lumbak contributors, under the MIT license
//! (see THIRD-PARTY.md), and fitted to the glass here.
use std::ffi::c_void;
use std::sync::OnceLock;
use windows::core::{factory, h, w, IUnknown, Interface, Result, GUID, HRESULT, PCSTR};
use windows::Foundation::Metadata::ApiInformation;
use windows::Win32::Foundation::{E_FAIL, E_NOTIMPL, HWND, RECT};
use windows::Win32::Graphics::Dwm::*;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};
use windows::UI::Composition::{Compositor, ContainerVisual, Visual};

/// dwmapi's number 147: (our window, the pictured one, 2, how, the DirectComposition device, the
/// visual it makes, its thumbnail).
type Picture = unsafe extern "system" fn(HWND, HWND, u32, *const DWM_THUMBNAIL_PROPERTIES, *mut c_void, *mut *mut c_void, *mut isize) -> HRESULT;

/// A flag of the properties that is not in the documentation: without it a picture that is a visual
/// can't be changed (E_INVALIDARG).
const ENABLE3D: u32 = 0x400_0000;

/// `IDCompositionDesktopDevice`.
const DESKTOP_DEVICE: GUID = GUID::from_u128(0x5f4633fe_1e08_4cb8_8c75_ce24333f5602);

/// A compositor that is a DirectComposition device too, which is what a picture's visual is made on
/// (`IInteropCompositorFactoryPartner::CreateInteropCompositor`). It does all the usual one does.
pub(crate) fn compositor() -> Result<Compositor> {
    type Make = unsafe extern "system" fn(*mut c_void, *mut c_void, *mut c_void, *const GUID, *mut *mut c_void) -> HRESULT;
    const FACTORY: GUID = GUID::from_u128(0x22118adf_23f1_4801_bcfa_66cbf48cc51b);
    unsafe {
        let any: IUnknown = factory::<Compositor, IUnknown>()?;
        let (mut f, mut made) = (std::ptr::null_mut(), std::ptr::null_mut());
        any.query(&FACTORY, &mut f).ok()?;
        let _f = IUnknown::from_raw(f);
        // Its first method, after the six of IInspectable: (device, callback, iid, out).
        let table = *(f as *const *const Make);
        (*table.add(6))(f, std::ptr::null_mut(), std::ptr::null_mut(), &Compositor::IID, &mut made).ok()?;
        if made.is_null() {
            Err(E_FAIL.into())
        } else {
            Ok(Compositor::from_raw(made))
        }
    }
}

/// Looked up once: whether it is there does not change while the program runs.
fn picture() -> Result<Picture> {
    static FOUND: OnceLock<Option<Picture>> = OnceLock::new();
    FOUND.get_or_init(|| find().ok()).ok_or(E_NOTIMPL.into())
}
fn find() -> Result<Picture> {
    // Only where the number is known to be that function: Windows 11 (contract 14 is its first).
    if !ApiInformation::IsApiContractPresentByMajor(h!("Windows.Foundation.UniversalApiContract"), 14)? {
        return Err(E_NOTIMPL.into());
    }
    unsafe {
        let f = GetProcAddress(LoadLibraryExW(w!("dwmapi.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32)?, PCSTR(147 as _)).ok_or(E_NOTIMPL)?;
        Ok(std::mem::transmute::<unsafe extern "system" fn() -> isize, Picture>(f))
    }
}

/// One picture as Windows makes it.
pub(crate) struct Print {
    pub id: isize,
    /// Holds the visual, which is Windows' own: touching that one (hiding it) ends the process.
    pub holder: ContainerVisual,
}

/// A whole picture, `w` x `h` px.
pub(crate) fn how((w, h): (i32, i32), opacity: u8) -> DWM_THUMBNAIL_PROPERTIES {
    DWM_THUMBNAIL_PROPERTIES {
        dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_OPACITY | DWM_TNP_VISIBLE | ENABLE3D,
        rcDestination: RECT { left: 0, top: 0, right: w, bottom: h },
        opacity,
        fVisible: true.into(),
        ..Default::default()
    }
}

impl Print {
    /// Of `w` x `h` px, which is what it should measure on screen: Windows makes a small picture smooth,
    /// while a big one scaled down by our visual has jagged text.
    pub fn new(comp: &Compositor, on: HWND, of: HWND, (w, h): (f32, f32)) -> Result<Self> {
        let how = how((w as i32, h as i32), 255);
        let holder = comp.CreateContainerVisual()?;
        let (mut device, mut made, mut id) = (std::ptr::null_mut(), std::ptr::null_mut(), 0);
        let make = picture()?;
        unsafe {
            comp.query(&DESKTOP_DEVICE, &mut device).ok()?;
            let device = IUnknown::from_raw(device);
            make(on, of, 2, &how, device.as_raw(), &mut made, &mut id).ok()?;
            let print = Print { id, holder }; // from here on, dropping it lets the picture go
            if made.is_null() {
                return Err(E_FAIL.into());
            }
            print.holder.Children()?.InsertAtTop(&IUnknown::from_raw(made).cast::<Visual>()?)?;
            Ok(print)
        }
    }
}

impl Drop for Print {
    fn drop(&mut self) {
        unsafe { _ = DwmUnregisterThumbnail(self.id) };
        if let Ok(p) = self.holder.Parent() {
            _ = p.Children().and_then(|c| c.Remove(&self.holder));
        }
    }
}
