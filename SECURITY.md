# Security policy

## Supported versions

Rasf has not been released yet. Until the first release, only the `main` branch is supported, and fixes go there.

## Reporting a problem

Please **do not** open a public issue for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainer can see the report.

Please include:

- what the problem is and what someone could do with it
- the steps or a file that shows it (Rasf opens untrusted files, so a sample file is often the best proof)
- the version or commit, and your operating system

You should get a first answer within a week. We will tell you what we plan to do and credit you in the fix unless you prefer otherwise.

## What we care about most

- **Files:** opening a file must never run code or change other files, and saving must write exactly the intended bytes.
- **Desktop app:** the page in the window may only read and write files the user chose in a system dialog.
- **Hidden direction characters:** text that looks different from what it is (for example the "Trojan Source" tricks with bidirectional controls). Rasf shows such characters as visible markers; a way to hide them is a security problem.
