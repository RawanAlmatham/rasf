# The site

The landing page of Rasf and the user guide, in Arabic and English. Decision D-081.

## Build and look

```
npm run site          builds site/dist
npm run site:serve    builds, and serves it at http://localhost:4321 (rebuilt when a page is asked for)
```

`site/dist` is generated and not committed.

## What is where

| File | Holds |
|---|---|
| `site/lib/strings.mjs` | Every word of the landing page, in both languages. Change wording here. |
| `site/lib/pages.mjs` | The HTML of the landing page and of the guide page, and which window pictures they show. |
| `site/lib/markdown.mjs` | Turns the guide's Markdown into HTML. It covers what the guide uses: headings, lists, tables, pictures, links, bold, italic, code, `<kbd>`. |
| `site/assets/style.css` | The look. Colours of the identity only: teal, amber, navy. |
| `site/assets/site.js` | The one script: points the download links at the newest release. |
| `site/build.mjs` | Puts it together, with the fonts and pictures. |
| `test/site.test.ts` | Both languages have the same parts, every link inside the site leads somewhere, the download names match `releasing.md`. |

## Where the content comes from

- **The guide page** is made from `docs/guide/ar.md` and `en.md` at build time. Edit the guide there; the site follows. Its own list of contents and its link to the other language are left out, because the page has them at the side and in the bar.
- **The window pictures** are in `site/img`: captures of the real Windows window, shown whole or in part. To change one, build the app (`npm run desktop:build`), take the window pictures again with `bash apps/desktop/scripts/ci-screenshots.sh tmp/window`, and copy the new picture of the same name from `tmp/window` into `site/img`. The parts are given in the picture's own pixels in `PICTURES` in `pages.mjs`.
- **The fonts** are copied from the `@fontsource` packages the app already uses. The site calls no outside service for fonts, and has no tracking and no cookies.

## Downloads

Every download link is written as the page of the releases (`…/releases`, newest first). When the page opens, `site.js` asks the releases API for the newest published release (the first of the list, so that a release marked as a pre-release is found too; `releases/latest` leaves those out) and points each link at its file, found by how the file name ends (`_x64-setup.exe`, `_aarch64.dmg` and so on, the names of [releasing.md](releasing.md)). If the answer does not come, the links stay as they were. So nothing in the site names a version, and a new release needs no change here.

The download that stands out is the one of the visitor's system, found in the browser before the page is drawn (`data-os` on `<html>`). On a phone, none stands out.

While there is no published release the API answers 404, and the links open the releases page.

## Publishing

To publish, turn on GitHub Pages with "GitHub Actions" as the source and start the **Site** workflow by hand (`.github/workflows/site.yml`); its header says how to make it run on every change. The project's domain name is not written anywhere in the site: all links inside it are relative, so it works under any address.
