//! Files the user has chosen, and writing them safely.
//!
//! The page can only read and write files the user chose: in one of our
//! native dialogs, by dropping them on the window, by opening them with Rasf
//! from the system (file associations, a second start), or from the recent
//! files, which are files chosen earlier. Each chosen file gets a number; the
//! page never sends a path (decision D-020). The same file always gets the
//! same number, so the window can show its tab instead of opening it twice.

use std::collections::HashMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::SystemTime;

use notify::RecommendedWatcher;
use serde::Serialize;

pub struct Entry {
    pub path: PathBuf,
    /// Modification time when we last read or wrote the file.
    pub seen: Option<SystemTime>,
    pub exists: bool,
    pub watcher: Option<RecommendedWatcher>,
}

#[derive(Default)]
pub struct Files {
    next: u64,
    pub entries: HashMap<u64, Entry>,
    /// Same-file key (see `same_file_key`) -> number.
    by_key: HashMap<String, u64>,
}

pub type FilesState = Mutex<Files>;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HostFileDto {
    pub id: String,
    pub name: String,
    /// The file exists and cannot be written in place.
    pub read_only: bool,
}

/// Matches HostFileError's reasons in packages/editor/src/host/host.ts.
#[derive(Serialize, Debug)]
pub struct FileError {
    pub reason: &'static str,
    pub message: String,
}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        let reason = match error.kind() {
            io::ErrorKind::NotFound => "not-found",
            io::ErrorKind::PermissionDenied => "denied",
            _ => "failed",
        };
        FileError {
            reason,
            message: error.to_string(),
        }
    }
}

pub fn failed(message: impl Into<String>) -> FileError {
    FileError {
        reason: "failed",
        message: message.into(),
    }
}

pub fn not_open() -> FileError {
    FileError {
        reason: "not-found",
        message: "This file was not opened in this window".into(),
    }
}

pub fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|m| m.modified()).ok()
}

pub fn display_name(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

pub fn is_read_only(path: &Path) -> bool {
    fs::metadata(path)
        .map(|m| m.permissions().readonly())
        .unwrap_or(false)
}

/// A key that is the same for every way of naming one file: links and ".."
/// resolved, and on Windows and macOS without regard to letter case.
pub fn same_file_key(path: &Path) -> String {
    let resolved = fs::canonicalize(path).unwrap_or_else(|_| {
        // A file that does not exist yet (a new name in "Save as"): resolve
        // its folder.
        match (path.parent(), path.file_name()) {
            (Some(dir), Some(name)) => fs::canonicalize(dir)
                .map(|d| d.join(name))
                .unwrap_or_else(|_| path.to_path_buf()),
            _ => path.to_path_buf(),
        }
    });
    let text = resolved.to_string_lossy().into_owned();
    if cfg!(any(windows, target_os = "macos")) {
        text.to_lowercase()
    } else {
        text
    }
}

impl Files {
    /// Gives the file its number: the one it already has, or a new one.
    pub fn register(&mut self, path: PathBuf) -> HostFileDto {
        let key = same_file_key(&path);
        let id = match self.by_key.get(&key) {
            Some(&id) if self.entries.contains_key(&id) => id,
            _ => {
                self.next += 1;
                let id = self.next;
                let exists = path.exists();
                self.entries.insert(
                    id,
                    Entry {
                        path: path.clone(),
                        seen: None,
                        exists,
                        watcher: None,
                    },
                );
                self.by_key.insert(key, id);
                id
            }
        };
        self.dto(id).expect("just registered")
    }

    pub fn dto(&self, id: u64) -> Option<HostFileDto> {
        let entry = self.entries.get(&id)?;
        Some(HostFileDto {
            id: id.to_string(),
            name: display_name(&entry.path),
            read_only: is_read_only(&entry.path),
        })
    }

    pub fn path(&self, id: u64) -> Option<PathBuf> {
        self.entries.get(&id).map(|e| e.path.clone())
    }
}

pub fn parse_id(id: &str) -> Result<u64, FileError> {
    id.parse().map_err(|_| not_open())
}

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Writes a file safely.
///
/// - The bytes go to a new temporary file in the same folder, which is
///   flushed to the disk; only then does it take the place of the file. A
///   failed or interrupted save (disk full, power cut) leaves the old file as
///   it was, and at worst a temporary file next to it.
/// - A link is followed: the file it points to is written, the link stays.
/// - On Windows the swap keeps the file's attributes, permissions, creation
///   time and other data streams (ReplaceFileW). Elsewhere the permissions are
///   copied, and the owner where the system allows.
/// - A read-only file is refused before anything is written.
///
/// Not kept: hard links (the file named here becomes a file of its own).
pub fn write_replacing(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let target = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let existing = fs::metadata(&target).ok();
    if let Some(meta) = &existing {
        if meta.is_dir() {
            return Err(io::Error::other("This is a folder, not a file"));
        }
        if meta.permissions().readonly() {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "The file is read-only",
            ));
        }
    }
    let dir = target
        .parent()
        .ok_or_else(|| io::Error::other("The file has no folder"))?;
    let temp = dir.join(format!(
        ".{}.{}-{}.saving",
        display_name(&target),
        std::process::id(),
        TEMP_COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let result = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        match &existing {
            Some(meta) => swap_in(&temp, &target, meta),
            None => fs::rename(&temp, &target),
        }
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

#[cfg(windows)]
fn swap_in(temp: &Path, target: &Path, _meta: &fs::Metadata) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{ReplaceFileW, REPLACEFILE_IGNORE_MERGE_ERRORS};
    let wide = |p: &Path| -> Vec<u16> { p.as_os_str().encode_wide().chain(Some(0)).collect() };
    let (to, from) = (wide(target), wide(temp));
    // SAFETY: both strings are NUL-terminated wide strings that outlive the call.
    let ok = unsafe {
        ReplaceFileW(
            to.as_ptr(),
            from.as_ptr(),
            std::ptr::null(),
            REPLACEFILE_IGNORE_MERGE_ERRORS,
            std::ptr::null(),
            std::ptr::null(),
        )
    };
    if ok != 0 {
        return Ok(());
    }
    let error = io::Error::last_os_error();
    // Some file systems (network shares) cannot replace: fall back to a rename.
    if error.raw_os_error() == Some(1) || error.raw_os_error() == Some(50) {
        return fs::rename(temp, target);
    }
    Err(error)
}

#[cfg(unix)]
fn swap_in(temp: &Path, target: &Path, meta: &fs::Metadata) -> io::Result<()> {
    use std::os::unix::fs::MetadataExt;
    fs::set_permissions(temp, meta.permissions())?;
    // Only possible when we may (the same user, or root); never an error.
    let _ = std::os::unix::fs::chown(temp, Some(meta.uid()), Some(meta.gid()));
    fs::rename(temp, target)?;
    if let Some(dir) = target.parent() {
        if let Ok(dir) = fs::File::open(dir) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

#[cfg(not(any(windows, unix)))]
fn swap_in(temp: &Path, target: &Path, meta: &fs::Metadata) -> io::Result<()> {
    fs::set_permissions(temp, meta.permissions())?;
    fs::rename(temp, target)
}

#[cfg(test)]
mod tests {
    use super::*;

    pub fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("rasf-desktop-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn writes_exact_bytes_and_leaves_no_temporary_file() {
        let dir = scratch("exact");
        let path = dir.join("ملف.json");
        fs::write(&path, b"old").unwrap();
        // UTF-16 LE byte-order mark, CR, LF, a lone CR and a high byte.
        let bytes = [0xff, 0xfe, 0x0d, 0x0a, 0x0d, 0x80, 0x00];
        write_replacing(&path, &bytes).unwrap();
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert_eq!(names(&dir), vec!["ملف.json".to_string()]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn creates_a_new_file() {
        let dir = scratch("new");
        let path = dir.join("new.txt");
        write_replacing(&path, b"a\r\nb").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"a\r\nb");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_failed_write_keeps_the_old_content() {
        let dir = scratch("fail");
        let path = dir.join("keep.txt");
        fs::write(&path, b"keep me").unwrap();
        // A folder where the file's folder should be makes the write fail.
        let inside = dir.join("keep.txt").join("child.txt");
        assert!(write_replacing(&inside, b"new").is_err());
        assert_eq!(fs::read(&path).unwrap(), b"keep me");
        assert_eq!(names(&dir), vec!["keep.txt".to_string()]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_read_only_file_and_leaves_it_alone() {
        let dir = scratch("readonly");
        let path = dir.join("locked.txt");
        fs::write(&path, b"locked").unwrap();
        let mut perms = fs::metadata(&path).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&path, perms.clone()).unwrap();
        assert!(is_read_only(&path));
        let error = write_replacing(&path, b"new").unwrap_err();
        assert_eq!(FileError::from(error).reason, "denied");
        assert_eq!(fs::read(&path).unwrap(), b"locked");
        assert_eq!(names(&dir), vec!["locked.txt".to_string()]);
        #[allow(clippy::permissions_set_readonly_false)]
        perms.set_readonly(false);
        fs::set_permissions(&path, perms).unwrap();
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn keeps_windows_attributes_and_creation_time() {
        use std::os::windows::ffi::OsStrExt;
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::{
            SetFileAttributesW, FILE_ATTRIBUTE_ARCHIVE, FILE_ATTRIBUTE_HIDDEN,
        };
        let dir = scratch("attributes");
        let path = dir.join("hidden.txt");
        fs::write(&path, b"old").unwrap();
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        // SAFETY: a NUL-terminated wide string.
        unsafe {
            SetFileAttributesW(
                wide.as_ptr(),
                FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_ARCHIVE,
            )
        };
        let created = fs::metadata(&path).unwrap().creation_time();
        std::thread::sleep(std::time::Duration::from_millis(20));
        write_replacing(&path, b"new").unwrap();
        let meta = fs::metadata(&path).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_ne!(meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN, 0);
        assert_eq!(meta.creation_time(), created);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn keeps_permissions_and_writes_through_a_link() {
        use std::os::unix::fs::PermissionsExt;
        let dir = scratch("unix");
        let real = dir.join("real.txt");
        fs::write(&real, b"old").unwrap();
        fs::set_permissions(&real, fs::Permissions::from_mode(0o640)).unwrap();
        let link = dir.join("link.txt");
        std::os::unix::fs::symlink(&real, &link).unwrap();
        write_replacing(&link, b"new").unwrap();
        assert!(fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(fs::read(&real).unwrap(), b"new");
        let mode = fs::metadata(&real).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o640);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_same_file_gets_the_same_number() {
        let dir = scratch("same");
        let path = dir.join("a.json");
        fs::write(&path, b"{}").unwrap();
        let mut files = Files::default();
        let first = files.register(path.clone());
        let again = files.register(dir.join(".").join("a.json"));
        assert_eq!(first.id, again.id);
        if cfg!(windows) {
            let upper = files.register(dir.join("A.JSON"));
            assert_eq!(first.id, upper.id);
        }
        let other = files.register(dir.join("b.json"));
        assert_ne!(first.id, other.id);
        assert!(!first.read_only);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn io_errors_map_to_host_reasons() {
        let not_found: FileError = io::Error::from(io::ErrorKind::NotFound).into();
        let denied: FileError = io::Error::from(io::ErrorKind::PermissionDenied).into();
        let other: FileError = io::Error::other("disk full").into();
        assert_eq!(not_found.reason, "not-found");
        assert_eq!(denied.reason, "denied");
        assert_eq!(other.reason, "failed");
    }
}
