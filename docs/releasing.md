# Releasing Rasf

How a version goes from `main` to the people who use Rasf. Decisions D-076 (version numbers and releases) and D-077 (updates).

## Version numbers

`MAJOR.MINOR.PATCH`, as in semantic versioning:

| Change | Example | Which number |
|---|---|---|
| Fixes only | 1.0.0 → 1.0.1 | the last |
| Something new, nothing that worked stops working | 1.0.1 → 1.1.0 | the middle |
| Something that worked stops working (a settings file it cannot read, a system no longer supported) | 1.4.2 → 2.0.0 | the first |
| A test version, before the real one | 1.1.0-beta.1, 1.1.0-beta.2 | a label after a dash |

Before 1.0.0 the versions are `1.0.0-beta.N`: test versions of the first release.

**The version is written in one place:** `"version"` in the root `package.json`. The desktop app reads it (`apps/desktop/src-tauri/tauri.conf.json` points there), and so does About (`apps/web/src/version.ts`). The other `package.json` files and `Cargo.toml` keep `0.0.0`, which nothing reads.

## Day to day

Nothing changes: one branch per issue, merged into `main` with `--no-ff` and `Closes #n`. `main` is always in a state that could be released, but nothing reaches users until a release is published.

## Making a release

1. **A maintainer decides** that what is on `main` goes out, and as which version.
2. **Release notes.** Write `docs/releases/<version>.md`, in English and Arabic, from the issues closed since the last release:

   ```
   gh issue list --repo qunaieer/rasf --state closed --search "closed:>YYYY-MM-DD" --limit 200
   ```

   Short: what is new, what is fixed, anything the user must know. The notes are the body of the GitHub release, and go into `latest.json` too: the app shows the list of the window's language in Settings > About before updating (D-093), so keep the summary line in bold and the changes as a list under `## English` and `## العربية`.
3. **The version.** Change `"version"` in the root `package.json`, run `npm install` (it writes the lock file), and commit both with the notes on `main`: `Release 1.1.0`.
4. **The tag.** `git tag v1.1.0` on that commit, then `git push origin main v1.1.0`.
5. **The Release workflow** (`.github/workflows/release.yml`) starts on the tag. It checks that the tag matches the version and that the notes exist, builds on the three systems, and puts everything in a **draft** release:

   | File | For |
   |---|---|
   | `Rasf_<v>_x64-setup.exe` | Windows installer (per user, no administrator rights) |
   | `Rasf_<v>_x64_portable.zip` | Windows, portable: unzip and run `Rasf.exe` |
   | `Rasf_<v>_aarch64.dmg`, `Rasf_<v>_x64.dmg` | macOS, Apple silicon and Intel |
   | `Rasf_<v>_amd64.deb`, `Rasf_<v>_x86_64.rpm`, `Rasf_<v>_amd64.AppImage` | Linux |
   | `*.app.tar.gz`, `.sig` files, `latest.json` | the app's updater |
   | `SHA256SUMS.txt` | the checksum of every file |

6. **A maintainer opens the draft** (github.com/qunaieer/rasf/releases), reads it, may try a file, and presses **Publish release**. Until then nobody sees it. Leave **Set as a pre-release** unticked, for a beta too: the updater, the README and the user guide follow `releases/latest`, and GitHub leaves a pre-release out of it, so they would find nothing (the site alone reads the list and would still find it).
7. **Updates.** Every installed copy that allowed it looks at the newest published release at most once every three days and offers to update (D-077). `latest.json` has one entry per system, and on Linux one per kind of install: `linux-x86_64-deb` and `linux-x86_64-rpm` update from their own package, `linux-x86_64` (the AppImage) from the AppImage.

A fix that cannot wait is the same, with the next patch number.

If the workflow fails, fix the cause on `main`, delete the draft release and the tag (`git push --delete origin v1.1.0`, `git tag -d v1.1.0`), and tag again.

## Building on one machine, without GitHub Actions

When testers need a version before it is released, or GitHub Actions cannot be used (D-079), the files can be built on one machine. Testers install them by hand; there is no updater in them.

- **Windows:** `npm run desktop:build`. The installer is in `apps/desktop/src-tauri/target/release/bundle/nsis/`. For the portable zip, put `rasf-desktop.exe` (renamed `Rasf.exe`), an empty `rasf-settings.json`, `LICENSE.txt` and `apps/desktop/src-tauri/notices/THIRD-PARTY-NOTICES.txt` in one zip.
- **Linux, in Docker:** once, `docker build -t rasf-linux-build apps/desktop/scripts/linux` (about 2 GB); then `bash apps/desktop/scripts/linux/build.sh <output folder>` builds the last commit into a deb, an rpm and an AppImage (about 15 minutes). If an antivirus inspects secure connections, export its root certificate into `apps/desktop/scripts/linux/certs/` first (see the Dockerfile).
- **macOS:** only on a Mac or on GitHub Actions.

Write `SHA256SUMS.txt` beside the files (`sha256sum`) before sending them.

## The update key (once)

Updates are signed with a key of their own (not the same thing as code signing, D-078). Its private half signs every release in CI; its public half is built into the app, which refuses any update not signed with it. **If the private key or its password is lost, installed copies can no longer be updated automatically:** users would have to install the next version by hand.

A maintainer creates it once, on their own computer, and keeps the key and its password in their password manager:

```
npx tauri signer generate -w "$HOME/.tauri/rasf-updater.key"
```

Then, in the repository's Settings > Secrets and variables > Actions:

- secret `TAURI_SIGNING_PRIVATE_KEY`: the content of `rasf-updater.key`
- secret `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: its password
- variable `RASF_UPDATER_PUBKEY`: the content of `rasf-updater.key.pub`

Or with the GitHub command line, from the folder of the key:

```
gh secret set TAURI_SIGNING_PRIVATE_KEY --repo qunaieer/rasf < rasf-updater.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo qunaieer/rasf
gh variable set RASF_UPDATER_PUBKEY --repo qunaieer/rasf --body "$(cat rasf-updater.key.pub)"
```

A build without the public key (any local build, `npm run desktop:dev`) has no updater at all.

## Code signing

Not yet (D-078): the installers are not signed, so Windows shows "Windows protected your PC" the first time and macOS asks the user to allow the app. The macOS bundle is signed ad hoc (`signingIdentity: "-"` in `tauri.conf.json`, no certificate): without a valid signature, macOS on Apple silicon calls a downloaded app "damaged" and offers no way to open it. The Desktop and Release workflows check that signature on every macOS build. The user guide explains both, and how to check a file against `SHA256SUMS.txt`. A maintainer may apply to SignPath Foundation for free signing of the Windows builds.

## Licences

The installers carry `LICENSE.txt` and `THIRD-PARTY-NOTICES.txt` (the fonts, the libraries in the page and the Rust crates, with their licence texts). The notices are written during the build by `scripts/notices.mjs` for the system being built (`apps/desktop/src-tauri/release.conf.json`).
