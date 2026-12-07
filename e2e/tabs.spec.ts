// The row of tabs (decision D-054): a row of its own under the
// strip. Tabs keep their width; when they do not fit, an arrow at each end
// moves through them. Chromium only (decision D-028).

import { expect, test, type Page } from '@playwright/test';
import { openPage, tabNames } from './support.ts';

const NAMES = Array.from({ length: 14 }, (_, i) => `file-number-${i + 1}.json`);

async function openMany(page: Page, names: readonly string[] = NAMES): Promise<void> {
  await page.evaluate((list) => {
    for (const name of list) window.rasf.app.openBytes(new TextEncoder().encode('{}'), name);
  }, names);
  await expect.poll(async () => (await tabNames(page)).length).toBeGreaterThanOrEqual(names.length);
}

/** Where the row of tabs has been moved to, and what is hidden at each end. */
const row = (page: Page) =>
  page.evaluate(() => {
    const tabs = document.querySelector('#tabs') as HTMLElement;
    const back = document.querySelector('#tabs-back') as HTMLButtonElement;
    const on = document.querySelector('#tabs-on') as HTMLButtonElement;
    return {
      moved: Math.round(Math.abs(tabs.scrollLeft)),
      hidden: tabs.scrollWidth - tabs.clientWidth,
      back: back.hidden ? 'hidden' : back.disabled ? 'off' : 'on',
      on: on.hidden ? 'hidden' : on.disabled ? 'off' : 'on',
    };
  });

test('the tabs are a row of their own, under the strip', async ({ page }) => {
  await openPage(page, 'json/content.json');
  const box = async (selector: string) => {
    const b = await page.locator(selector).boundingBox();
    if (!b) throw new Error(selector);
    return b;
  };
  const strip = await box('#strip');
  const tabs = await box('#tabs');
  expect(tabs.y).toBeGreaterThanOrEqual(strip.y + strip.height - 1);
  // The tools are in the strip, next to the icon; the direction switch is at its far end.
  const tools = await box('#tools');
  const brand = await box('.brand');
  const direction = await box('#direction');
  expect(tools.y).toBeLessThan(tabs.y);
  expect(tools.x).toBeGreaterThanOrEqual(brand.x + brand.width - 1);
  expect(direction.x).toBeGreaterThan(tools.x + tools.width);
  // A few tabs fit: no arrows.
  expect(await row(page)).toMatchObject({ back: 'hidden', on: 'hidden' });
});

test('crowded tabs keep their width, and the arrows move through them', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await openPage(page);
  await openMany(page);
  // No tab is squeezed: every name is shown whole.
  const cut = await page.evaluate(
    () =>
      Array.from(document.querySelectorAll<HTMLElement>('#tabs .tab-name')).filter(
        (name) => name.scrollWidth > name.clientWidth + 1,
      ).length,
  );
  expect(cut).toBe(0);
  // The tab in front (the last one opened) is in view, at the end of the row.
  await expect(page.locator('#tabs .tab[aria-selected="true"]')).toBeInViewport();
  let now = await row(page);
  expect(now.hidden).toBeGreaterThan(100);
  expect(now).toMatchObject({ back: 'on', on: 'off' });

  // Back, until the first tab is in view.
  for (let i = 0; i < 12 && (await row(page)).back === 'on'; i++) {
    const before = (await row(page)).moved;
    await page.locator('#tabs-back').click();
    await expect.poll(async () => (await row(page)).moved).toBeLessThan(before);
    await page.waitForTimeout(350);
  }
  now = await row(page);
  expect(now).toMatchObject({ moved: 0, back: 'off', on: 'on' });
  await expect(page.locator('#tabs .tab').first()).toBeInViewport();
  // The file in front has not changed: the arrows only move the row.
  await expect(page.locator('#tabs .tab[aria-selected="true"] .tab-name')).toHaveText(
    NAMES[NAMES.length - 1] as string,
  );

  // And on again.
  await page.locator('#tabs-on').click();
  await expect.poll(async () => (await row(page)).moved).toBeGreaterThan(0);

  // Choosing a file that is out of view brings its tab into view.
  await page.keyboard.press('Control+Tab');
  await expect(page.locator('#tabs .tab[aria-selected="true"]')).toBeInViewport();
});

test('the wheel moves the row; closing tabs takes the arrows away', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await openPage(page);
  await openMany(page);
  const start = (await row(page)).moved;
  await page.locator('#tabs').hover();
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await row(page)).moved).toBeLessThan(start);
  // Close until they fit.
  for (let i = 0; i < 12; i++) await page.keyboard.press('Control+w');
  await expect.poll(async () => (await row(page)).back).toBe('hidden');
});

test('in the Arabic window the row starts from the right and "back" points right', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await openPage(page);
  await page.evaluate(() => window.rasf.setLanguage('ar'));
  await openMany(page);
  const places = await page.evaluate(() => {
    const left = (selector: string): number =>
      (document.querySelector(selector) as Element).getBoundingClientRect().left;
    return { back: left('#tabs-back'), tabs: left('#tabs'), on: left('#tabs-on') };
  });
  expect(places.back).toBeGreaterThan(places.tabs);
  expect(places.on).toBeLessThan(places.tabs);
  expect(await row(page)).toMatchObject({ back: 'on', on: 'off' });
  await page.locator('#tabs-back').click();
  await expect.poll(async () => (await row(page)).on).toBe('on');
  await expect(page.locator('#tabs-back')).toHaveAttribute('aria-label', 'التبويبات السابقة');
});
