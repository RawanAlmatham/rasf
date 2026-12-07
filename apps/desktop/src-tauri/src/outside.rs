//! What the Markdown preview asks of the system (decision D-065):
//! opening a link in the system's browser, and reading a picture stored
//! beside the file that is open.
//!
//! Both are narrow on purpose. A link is opened only when it is a web or an
//! e-mail address, and it is handed to the system as one argument, never
//! through a command line that a shell reads. A picture is read only for a
//! file the user has open, only when the address written in that file leads
//! to a file with the ending of a picture, and only up to a size.

use std::path::{Component, Path, PathBuf};
use std::process::Command;

/// The longest address that is handed on.
const MAX_LINK: usize = 2000;
/// The largest picture that is read: more than this is not shown.
pub const MAX_PICTURE: u64 = 24 * 1024 * 1024;

/// The endings of the files a page can show as a picture.
const PICTURE_ENDINGS: [&str; 9] = [
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico",
];

/// True for an address the system may be asked to open: `http://`,
/// `https://` or `mailto:`, with nothing in it that a command line could
/// read as more than one word.
pub fn is_openable(address: &str) -> bool {
    let lower = address.to_ascii_lowercase();
    let known = lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("mailto:");
    known
        && address.len() <= MAX_LINK
        && !address.chars().any(|c| {
            c.is_whitespace()
                || c.is_control()
                || matches!(c, '"' | '\'' | '<' | '>' | '`' | '^' | '|')
        })
}

/// Opens a web or e-mail address in the system's browser or mail program.
pub fn open_link(address: &str) -> std::io::Result<()> {
    if !is_openable(address) {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "Not a web or e-mail address",
        ));
    }
    launcher(address).spawn().map(|_| ())
}

#[cfg(windows)]
fn launcher(address: &str) -> Command {
    // The address is one argument of a program that hands it to whatever the
    // system has set for it. No shell reads it.
    let mut command = Command::new("rundll32.exe");
    command.arg("url.dll,FileProtocolHandler").arg(address);
    command
}

#[cfg(target_os = "macos")]
fn launcher(address: &str) -> Command {
    let mut command = Command::new("open");
    command.arg(address);
    command
}

#[cfg(all(not(windows), not(target_os = "macos")))]
fn launcher(address: &str) -> Command {
    let mut command = Command::new("xdg-open");
    command.arg(address);
    command
}

/// Undoes percent escapes (`%20`): of an address written in a file, and of
/// text the page sends in a header (encodeURIComponent).
pub fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let hex = |b: u8| (b as char).to_digit(16).map(|d| d as u8);
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(high), Some(low)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                out.push(high * 16 + low);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The place of a picture written in `file` as `written`
/// (`images/logo.png`, `../art/a.jpg`, `شعار.png`), or None when the address
/// is not that of a picture on this computer: an address with a scheme
/// (`https:`, `data:`), an empty one, or a file whose ending is not a
/// picture's. Whether the file exists is for the caller to find out.
pub fn picture_beside(file: &Path, written: &str) -> Option<PathBuf> {
    let written = written.trim();
    // What follows "?" or "#" is for a web server, not part of the name.
    let name = written.split(['?', '#']).next().unwrap_or("");
    if name.is_empty() || name.contains('\0') {
        return None;
    }
    // A scheme: letters, then a colon, and more than the one letter of a drive.
    if let Some(colon) = name.find(':') {
        let scheme = &name[..colon];
        if scheme.len() > 1
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '+')
        {
            return None;
        }
    }
    let name = percent_decode(name);
    // Only a place relative to the file's folder (D-065). A rooted path or a
    // drive would leave it, and a network address (\\host\share\a.png) would
    // make Windows connect to that machine and offer the user's credentials.
    let relative = Path::new(&name);
    if relative.has_root()
        || relative
            .components()
            .any(|part| matches!(part, Component::Prefix(_)))
    {
        return None;
    }
    let path = file.parent()?.join(relative);
    let ending = path.extension()?.to_str()?.to_ascii_lowercase();
    PICTURE_ENDINGS.contains(&ending.as_str()).then_some(path)
}

/// The kind of a picture, for the page that shows it.
pub fn picture_kind(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("bmp") => "image/bmp",
        Some("svg") => "image/svg+xml",
        Some("avif") => "image/avif",
        Some("ico") => "image/x-icon",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_and_mail_addresses_are_opened() {
        assert!(is_openable("https://example.org/docs/الدليل?a=1&b=2#top"));
        assert!(is_openable("http://example.org"));
        assert!(is_openable("mailto:help@example.org"));
        assert!(is_openable("HTTPS://EXAMPLE.ORG"));
        for address in [
            "",
            "example.org",
            "file:///C:/Windows/system32/calc.exe",
            "C:\\Windows\\system32\\calc.exe",
            "javascript:alert(1)",
            "ms-settings:privacy",
            "https://example.org/a b",
            "https://example.org/\"& calc",
            "https://example.org/a\nb",
            "https://example.org/a|b",
        ] {
            assert!(!is_openable(address), "{address}");
        }
        assert!(!is_openable(&format!(
            "https://example.org/{}",
            "a".repeat(MAX_LINK)
        )));
    }

    #[test]
    fn a_picture_is_found_beside_its_file() {
        let file = Path::new("docs").join("guide.md");
        let beside = |written: &str| picture_beside(&file, written);
        assert_eq!(beside("logo.png"), Some(Path::new("docs").join("logo.png")));
        assert_eq!(
            beside("images/My%20Logo.PNG"),
            Some(Path::new("docs").join("images/My Logo.PNG"))
        );
        assert_eq!(
            beside("../art/a.jpg?raw=1"),
            Some(Path::new("docs").join("../art/a.jpg"))
        );
        assert_eq!(
            beside("شعار.svg#x"),
            Some(Path::new("docs").join("شعار.svg"))
        );
        // Not pictures on this computer.
        for written in [
            "",
            "https://example.org/a.png",
            "data:image/png;base64,AAAA",
            "file:///C:/a.png",
            "notes.txt",
            "program.exe",
            "folder/",
            "no-ending",
            // Not relative to the file's folder.
            "/pictures/a.png",
            "//host/share/a.png",
            "%2F%2Fhost%2Fshare%2Fa.png",
        ] {
            assert_eq!(beside(written), None, "{written}");
        }
        #[cfg(windows)]
        for written in [
            r"\\host\share\a.png",
            r"C:\pictures\a.png",
            "C:a.png",
            "D:/a.png",
        ] {
            assert_eq!(beside(written), None, "{written}");
        }
    }

    #[test]
    fn the_kind_of_a_picture_follows_its_ending() {
        assert_eq!(picture_kind(Path::new("a.PNG")), "image/png");
        assert_eq!(picture_kind(Path::new("a.jpeg")), "image/jpeg");
        assert_eq!(picture_kind(Path::new("a.svg")), "image/svg+xml");
    }
}
