//! The paired Bluetooth devices, and connecting those that a program can connect: what plays or records sound.
//!
//! Windows has no call that connects a device. For sound it has what its own "Connect" button does: the audio driver is
//! asked to try once. A mouse, a keyboard or a controller connects by itself when it is switched on or touched, and no
//! program can do that for it. Start at `paired`.
use crate::util::take;
use windows::core::*;
use windows::Devices::Bluetooth::*;
use windows::Devices::Enumeration::*;
use windows::Win32::Devices::Properties::DEVPKEY_Device_ContainerId;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::*;
use windows::Win32::Media::KernelStreaming::*;
use windows::Win32::System::Com::StructuredStorage::PropVariantToGUID;
use windows::Win32::System::Com::*;

#[derive(Clone, Debug, PartialEq, Default)]
pub struct Bluetooth {
    pub name: String,
    pub connected: bool,
    pub battery: Option<u8>,
    /// The same for everything Windows makes of one device; 0 when it does not say.
    pub id: u128,
    /// It has a sound driver, so it can be connected and disconnected from here.
    pub audio: bool,
}

/// The paired devices, the connected ones first.
pub fn paired() -> Vec<Bluetooth> {
    const CONNECTED: &HSTRING = h!("System.Devices.Aep.IsConnected");
    const CONTAINER: &HSTRING = h!("System.Devices.Aep.ContainerId");
    const BATTERY: &HSTRING = h!("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2");
    let sound: Vec<u128> = drivers().unwrap_or_default().into_iter().map(|d| d.0).collect();
    let ask = |selector: Result<HSTRING>| -> Result<Vec<Bluetooth>> {
        let props: windows_collections::IIterable<HSTRING> = vec![CONNECTED.clone(), CONTAINER.clone()].into();
        let all = DeviceInformation::FindAllAsyncAqsFilterAndAdditionalProperties(&selector?, &props)?.join()?;
        Ok(all
            .into_iter()
            .filter_map(|d| {
                let props = d.Properties().ok()?;
                let connected = props.Lookup(CONNECTED).ok().and_then(|v| v.cast::<windows::Foundation::IReference<bool>>().ok()?.Value().ok()).unwrap_or(false);
                let id = props.Lookup(CONTAINER).ok().and_then(|v| v.cast::<windows::Foundation::IReference<GUID>>().ok()?.Value().ok()).map_or(0, |g| g.to_u128());
                Some(Bluetooth { name: d.Name().ok()?.to_string(), connected, battery: None, id, audio: sound.contains(&id) })
            })
            .collect())
    };
    let mut out = ask(BluetoothDevice::GetDeviceSelectorFromPairingState(true)).unwrap_or_default();
    for d in ask(BluetoothLEDevice::GetDeviceSelectorFromPairingState(true)).unwrap_or_default() {
        match out.iter_mut().find(|o| o.name == d.name) {
            Some(o) => o.connected |= d.connected,
            None => out.push(d),
        }
    }
    // Battery levels hang on a driver-level device with a similar name.
    if out.iter().any(|d| d.connected) {
        let levels = || -> Result<Vec<(String, u8)>> {
            let props: windows_collections::IIterable<HSTRING> = vec![BATTERY.clone()].into();
            let all = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(h!("System.Devices.DeviceInstanceId:~<\"BTH\""), &props, DeviceInformationKind::Device)?.join()?;
            Ok(all
                .into_iter()
                .filter_map(|d| {
                    let v = d.Properties().ok()?.Lookup(BATTERY).ok()?.cast::<windows::Foundation::IReference<u8>>().ok()?.Value().ok()?;
                    Some((d.Name().ok()?.to_string(), v))
                })
                .collect())
        };
        for (name, v) in levels().unwrap_or_default() {
            if let Some(d) = out.iter_mut().find(|d| d.connected && name.starts_with(&d.name)) {
                d.battery = Some(v.min(100));
            }
        }
    }
    out.retain(|d| !d.name.is_empty());
    out.sort_by_key(|d| (!d.connected, d.name.to_lowercase()));
    out
}

/// Ask the sound drivers of this device to connect it, or to let it go. Whether any of them took the request; the
/// device may still be away, which `paired` shows a few seconds later.
pub fn connect(id: u128, on: bool) -> bool {
    let what = if on { KSPROPERTY_ONESHOT_RECONNECT } else { KSPROPERTY_ONESHOT_DISCONNECT };
    let request = KSIDENTIFIER { Anonymous: KSIDENTIFIER_0 { Anonymous: KSIDENTIFIER_0_0 { Set: KSPROPSETID_BtAudio, Id: what.0 as u32, Flags: KSPROPERTY_TYPE_GET } } };
    let mut taken = false;
    for (_, driver) in drivers().unwrap_or_default().iter().filter(|d| d.0 == id) {
        let mut said = 0;
        // Headphones have one driver for music and one for calls, and each is asked.
        taken |= unsafe { driver.KsProperty(&request, size_of::<KSIDENTIFIER>() as u32, std::ptr::null_mut(), 0, &mut said) }.is_ok();
    }
    taken
}

/// The sound drivers of Bluetooth devices, each with the id of its device. Also those of devices that are away.
fn drivers() -> Result<Vec<(u128, IKsControl)>> {
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let ends = all.EnumAudioEndpoints(eAll, DEVICE_STATE(DEVICE_STATEMASK_ALL))?;
        Ok((0..ends.GetCount()?).filter_map(|i| driver(&all, &ends.Item(i).ok()?).ok().flatten()).collect())
    }
}
/// The driver behind one input or output, when that is a Bluetooth one.
unsafe fn driver(all: &IMMDeviceEnumerator, end: &IMMDevice) -> Result<Option<(u128, IKsControl)>> {
    unsafe {
        let topology: IDeviceTopology = end.Activate(CLSCTX_ALL, None)?;
        let behind: IPart = topology.GetConnector(0)?.GetConnectedTo()?.cast()?;
        let name = take(behind.GetTopologyObject()?.GetDeviceId()?);
        // `…\bthenum#…` carries music, `…\bthhfenum#…` calls.
        if !name.to_ascii_lowercase().contains("bth") {
            return Ok(None);
        }
        let key = PROPERTYKEY { fmtid: DEVPKEY_Device_ContainerId.fmtid, pid: DEVPKEY_Device_ContainerId.pid };
        let id = PropVariantToGUID(&end.OpenPropertyStore(STGM_READ)?.GetValue(&key)?)?;
        let filter = all.GetDevice(&HSTRING::from(name))?;
        Ok(Some((id.to_u128(), filter.Activate(CLSCTX_ALL, None)?)))
    }
}
