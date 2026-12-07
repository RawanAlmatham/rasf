//! The language of the keyboard, read from the system before any key is
//! typed (decision D-035). The status bar shows Arabic or English.
//! A page cannot ask the system this; it can only guess from typed letters.

/// "ar" when the keyboard of the window in front is set to Arabic, "en"
/// for any other language, None where the system cannot say.
#[cfg(windows)]
pub fn keyboard_language() -> Option<&'static str> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetKeyboardLayout;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId,
    };
    // SAFETY: plain calls without pointers we own; a null window gives thread 0,
    // which asks for the calling thread's layout.
    let layout = unsafe {
        let window = GetForegroundWindow();
        let thread = GetWindowThreadProcessId(window, std::ptr::null_mut());
        GetKeyboardLayout(thread)
    };
    Some(language_of(layout as usize as u32))
}

#[cfg(not(windows))]
pub fn keyboard_language() -> Option<&'static str> {
    None
}

/// The low word of a keyboard layout is its language id; the low ten bits of
/// that are the primary language, 0x01 for Arabic (every Arabic country).
/// Used on Windows only; the tests run it everywhere.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn language_of(layout: u32) -> &'static str {
    if layout & 0x3ff == 0x01 {
        "ar"
    } else {
        "en"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arabic_layouts_of_every_country_are_arabic() {
        assert_eq!(language_of(0x0401_0401), "ar"); // Saudi Arabia
        assert_eq!(language_of(0x0c01_0c01), "ar"); // Egypt
        assert_eq!(language_of(0x1401_1401), "ar"); // Algeria
        assert_eq!(language_of(0x0409_0409), "en"); // United States
        assert_eq!(language_of(0x040c_040c), "en"); // French: not Arabic
    }
}
