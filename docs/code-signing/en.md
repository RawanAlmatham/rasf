# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

**Status:** Rasf has applied to the SignPath Foundation. Until the application is approved, the installers are not signed; the [user guide](../guide/en.md) explains the warning and how to check a download.

## What is signed

The Windows files of each release: the installer (`Rasf_<version>_x64-setup.exe`) and the program in the portable zip. They are built by the Release workflow of the [public repository](https://github.com/qunaieer/rasf) from the tagged commit, on GitHub's machines. Nothing is signed by hand or on a personal computer, and nothing is signed that was not built from this repository.

## Team and roles

- Committers and reviewers: [Fares Al-Qunaieer](https://github.com/qunaieer)
- Approvers: [Fares Al-Qunaieer](https://github.com/qunaieer)

Every change from someone outside the team is reviewed before it is merged. Every release is approved by hand before it is signed. Everyone on the team uses two-factor login on GitHub and on SignPath.

## Privacy

Rasf sends nothing about you or your files. It connects to the internet on its own only to look for a new version, at most once every three days, and only if you allowed it at the first start; that request carries no personal data. Pictures in the Markdown preview are fetched from the internet only when you press their button.

This site counts visits without cookies and without personal data (Umami), and respects "Do Not Track".

## Uninstalling

Windows: **Settings > Apps**, as for any program. macOS: delete Rasf from Applications. Linux: remove the package with your system's tool.
