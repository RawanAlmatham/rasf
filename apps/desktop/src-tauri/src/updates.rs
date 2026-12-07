//! New versions (decision D-077).
//!
//! The page decides when to look (only if the user allowed it, at most once
//! every three days) and asks the user before anything is installed; this
//! side does the looking and the installing. The address looked at is the
//! `latest.json` of the newest release of the repository on GitHub
//! (tauri.conf.json, `plugins.updater`): a plain request for a fixed file,
//! carrying nothing about the user or their files.
//!
//! Every download is checked against the public key before it is installed;
//! one that does not match is refused and the working version stays. The key
//! is given when the program is built (`RASF_UPDATER_PUBKEY`, set by the
//! Release workflow): a build without it has no updater at all, which is what
//! a local build or `tauri dev` gets.
//!
//! In portable mode nothing is installed: the page only says that a new
//! version exists and where to find it.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::storage::Place;

/// The public half of the key the releases are signed with.
pub const PUBKEY: Option<&str> = option_env!("RASF_UPDATER_PUBKEY");

/// True when this build can look for new versions.
pub fn enabled() -> bool {
    PUBKEY.is_some_and(|key| !key.trim().is_empty())
}

/// The plugin, when this build has a key.
pub fn plugin<R: Runtime>() -> Option<tauri::plugin::TauriPlugin<R, tauri_plugin_updater::Config>> {
    let key = PUBKEY.filter(|key| !key.trim().is_empty())?;
    Some(tauri_plugin_updater::Builder::new().pubkey(key).build())
}

/// What the page is told about a new version.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Available {
    version: String,
    /// The address of the release page, from the updater file.
    notes: Option<String>,
}

/// The update found by the last look, kept until the user says yes or no.
#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

/// Looks for a newer version. Resolves to nothing when there is none, or
/// when this build cannot look; rejects with a short reason when the look
/// itself failed (no network, for instance), which the page keeps quiet.
#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    pending: State<'_, Pending>,
) -> Result<Option<Available>, String> {
    if !enabled() {
        return Ok(None);
    }
    let updater = app.updater().map_err(|error| error.to_string())?;
    let found = updater.check().await.map_err(|error| error.to_string())?;
    let answer = found.as_ref().map(|update| Available {
        version: update.version.clone(),
        notes: update.body.clone(),
    });
    *pending.0.lock().map_err(|_| "locked")? = found;
    Ok(answer)
}

/// Downloads the version found by the last look, checks its signature,
/// installs it and starts the new version. On Windows the installer closes
/// the program itself. Rejects, with the working version still in place,
/// when anything fails.
#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    pending: State<'_, Pending>,
    place: State<'_, Place>,
) -> Result<(), String> {
    if place.portable {
        return Err("a portable copy is never updated in place".into());
    }
    let update = pending
        .0
        .lock()
        .map_err(|_| "locked")?
        .take()
        .ok_or("no update to install")?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|error| error.to_string())?;
    app.restart();
}
