//! Which files are a download that still arrives, and what it will be called. The same as `arriving.js` on Ubuntu.

/// Chrome and its kin, Firefox, and what others do.
const ENDS: [&str; 5] = [".crdownload", ".part", ".partial", ".download", ".opdownload"];

/// The name without that end, if it has one.
fn begun(name: &str) -> Option<&str> {
    let low = name.to_ascii_lowercase();
    ENDS.iter().find(|e| low.ends_with(**e)).and_then(|e| name.get(..name.len() - e.len()))
}

pub fn arriving(name: &str) -> bool {
    begun(name).is_some_and(|n| !n.is_empty())
}

/// The name it will have, or none while the browser keeps that to itself: `film.mp4.crdownload` and Firefox's
/// `film.Xy12ab3C.mp4.part` are both "film.mp4".
pub fn title(name: &str) -> Option<String> {
    let whole = begun(name)?;
    if whole.strip_prefix("Unconfirmed ").is_some_and(|n| n.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    let parts: Vec<&str> = whole.split('.').collect();
    let mixed = |p: &str| p.len() == 8 && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    let at = (1..parts.len().saturating_sub(1)).rev().take(2).find(|i| mixed(parts[*i])).filter(|_| name.to_ascii_lowercase().ends_with(".part"));
    Some(match at {
        Some(at) => [&parts[..at], &parts[at + 1..]].concat().join("."),
        None => whole.into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_download_has_the_name_it_will_have() {
        assert_eq!(["a.gguf.crdownload", "a.mp4.part", "a.mp4", "department", ".part"].map(arriving), [true, true, false, false, false]);
        let names = ["qwen4.Q6.gguf.crdownload", "Unconfirmed 48213.crdownload", "film.Xy12ab3C.mp4.part", "film.mp4.part", "code.aB3dE5gH.tar.gz.part"];
        assert_eq!(names.map(|n| title(n).unwrap_or_default()), ["qwen4.Q6.gguf", "", "film.mp4", "film.mp4", "code.tar.gz"]);
    }
}
