// New versions (decision D-077), with the fake desktop host: the
// question of the first start, the looks every three days at most, the bar
// over the file, the update itself, and a portable copy.

import { expect, test, type Page } from '@playwright/test';
import { installFakeHost, type FakeSetup } from './fake-desktop-host.ts';

async function start(page: Page, updates: NonNullable<FakeSetup['updates']>): Promise<void> {
  await installFakeHost(page, { updates });
  await load(page);
}

async function load(page: Page): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto('/', { timeout: 8000 });
      await page.waitForFunction(() => 'rasf' in window, undefined, { timeout: 8000 });
      break;
    } catch (error) {
      if (attempt >= 2) throw error;
    }
  }
  await page.evaluate(() => window.rasf.ready);
}

const stored = (page: Page): Promise<Record<string, unknown>> =>
  page.evaluate(() => JSON.parse(window.fake.settingsText() ?? '{}') as Record<string, unknown>);

test.describe('New versions', () => {
  test('the first start asks, after the language, in the language chosen; Yes looks at once', async ({
    page,
  }) => {
    await start(page, { version: '1.0.0-beta.2' });
    await page.locator('#first-run .first-run-choice[data-language="ar"]').click();
    const question = page.locator('#first-run-updates');
    await expect(question).toBeVisible();
    // Only the question and two answers.
    await expect(question.locator('p')).toHaveText([
      'تمكين رصف من البحث عن الإصدارات الجديدة دورياً؟',
    ]);
    await expect(question.locator('button')).toHaveText(['نعم', 'لا']);
    await expect(question.locator('#first-run-updates-yes')).toBeFocused();
    await question.locator('#first-run-updates-yes').click();
    await expect(question).toHaveCount(0);

    const bar = page.locator('#update');
    await expect(bar).toBeVisible();
    await expect(page.locator('#update-text')).toHaveText('إصدار جديد من رصف جاهز: 1.0.0-beta.2');
    await expect(bar.locator('button:visible')).toHaveText([
      'ما الجديد',
      'حدّث وأعد التشغيل',
      'لاحقاً',
    ]);
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual(['check']);
    const settings = await stored(page);
    expect(settings['checkUpdates']).toBe('yes');
    expect(settings['updatesCheckedAt']).toBeGreaterThan(0);

    // "What's new" opens the page of the release; "Later" puts the bar away.
    await page.locator('#update-news').click();
    expect(await page.evaluate(() => window.fake.links())).toEqual([
      'https://github.com/qunaieer/rasf/releases/latest',
    ]);
    await page.locator('#update-later').click();
    await expect(bar).toBeHidden();

    // The next start, within three days, does not look again.
    await load(page);
    await expect(page.locator('#first-run-updates')).toHaveCount(0);
    await expect(bar).toBeHidden();
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual(['check']);
  });

  test('No never looks; the setting in Settings turns it on later', async ({ page }) => {
    await start(page, { version: '1.0.0-beta.2' });
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await expect(page.locator('#first-run-updates p')).toHaveText(
      'Let Rasf look for new versions from time to time?',
    );
    await page.keyboard.press('Escape');
    await expect(page.locator('#first-run-updates')).toHaveCount(0);
    expect((await stored(page))['checkUpdates']).toBe('no');
    await load(page);
    await expect(page.locator('#first-run-updates')).toHaveCount(0);
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual([]);

    await page.evaluate(() =>
      (window.rasf.app as unknown as { showSettings(section: string): void }).showSettings(
        'editing',
      ),
    );
    const toggle = page.locator('#set-checkUpdates');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect((await stored(page))['checkUpdates']).toBe('yes');
  });

  test('restoring the original settings keeps the answer', async ({ page }) => {
    await start(page, {});
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-yes').click();
    await page.evaluate(() => window.rasf.app.settings.reset());
    expect((await stored(page))['checkUpdates']).toBe('yes');
  });

  test('Update and restart asks the host to install; a failure says so and changes nothing', async ({
    page,
  }) => {
    await start(page, { version: '1.0.1', failInstall: true });
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-yes').click();
    await expect(page.locator('#update-text')).toHaveText('A new version of Rasf is ready: 1.0.1');
    await page.locator('#update-install').click();
    await expect(page.locator('#update-text')).toHaveText(
      'The update did not succeed; this version stays as it is.',
    );
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual(['check', 'install']);
  });

  test('unsaved work is asked about before the update', async ({ page }) => {
    await start(page, { version: '1.0.1' });
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-yes').click();
    await page.keyboard.press('Control+n');
    await page.keyboard.type('2');
    await page.locator('#update-install').click();
    // The question of closing; Cancel keeps everything, and nothing is installed.
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual(['check']);
    await expect(page.locator('#update-text')).toHaveText('A new version of Rasf is ready: 1.0.1');
  });

  test('a portable copy is told, and sent to the download page', async ({ page }) => {
    await start(page, { version: '1.0.1', portable: true });
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-yes').click();
    await expect(page.locator('#update-text')).toHaveText(
      'A new version of Rasf is out: 1.0.1. A portable copy is not updated in place.',
    );
    await expect(page.locator('#update-install')).toHaveText('Download page');
    await page.locator('#update-install').click();
    expect(await page.evaluate(() => window.fake.links())).toEqual([
      'https://github.com/qunaieer/rasf/releases/latest',
    ]);
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual(['check']);
  });

  test('About looks now when asked, and says when there is nothing new or no connection', async ({
    page,
  }) => {
    await start(page, {});
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-no').click();
    await page.evaluate(() =>
      (window.rasf.app as unknown as { showSettings(section: string): void }).showSettings('about'),
    );
    await page.locator('#set-check-updates').click();
    // Said under the button, not in the bar behind Settings.
    await expect(page.locator('#set-update-text')).toHaveText('You have the newest version.');
    await expect(page.locator('#update')).toBeHidden();
    await expect(page.locator('#set-update-install')).toBeHidden();
    // Closing Settings does not bring "nothing new" to the bar.
    await page.keyboard.press('Escape');
    await expect(page.locator('#update')).toBeHidden();
  });

  test('About shows a new version under its button and updates from there', async ({ page }) => {
    await start(page, { version: '1.0.1' });
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-no').click();
    await page.evaluate(() =>
      (window.rasf.app as unknown as { showSettings(section: string): void }).showSettings('about'),
    );
    await page.locator('#set-check-updates').click();
    await expect(page.locator('#set-update-text')).toHaveText(
      'A new version of Rasf is ready: 1.0.1',
    );
    await expect(page.locator('#set-update button:visible')).toHaveText([
      'Update and restart',
      "What's new",
    ]);
    await expect(page.locator('#update')).toBeHidden();
    await page.locator('#set-update-install').click();
    expect(await page.evaluate(() => window.fake.updateCalls())).toEqual(['check', 'install']);
  });

  test("the notes of a new version are read in About, in the window's language (D-093)", async ({
    page,
  }) => {
    const notes = [
      '**A new test version: quicker preview.** Text.',
      '',
      '**نسخة تجريبية جديدة: معاينة أسرع.** نص.',
      '',
      '## English',
      '',
      '- **The preview** follows typing.',
      '- `latest.json` carries the notes.',
      '',
      '## العربية',
      '',
      '- **المعاينة** تتبع الكتابة.',
      '- الملاحظات داخل `latest.json`.',
      '',
      '**Not signed:** a note after the lists.',
    ].join('\n');
    await start(page, { version: '1.0.1', notes });
    await page.locator('#first-run .first-run-choice[data-language="ar"]').click();
    await page.locator('#first-run-updates-yes').click();
    // "What's new" in the bar opens the notes in About, not the browser.
    await expect(page.locator('#update-news')).toHaveText('ما الجديد');
    await page.locator('#update-news').click();
    const panel = page.locator('#set-update-notes');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.update-notes-summary')).toHaveText(
      'نسخة تجريبية جديدة: معاينة أسرع.',
    );
    await expect(panel.locator('li')).toHaveText([
      'المعاينة تتبع الكتابة.',
      'الملاحظات داخل latest.json.',
    ]);
    await expect(panel.locator('li b').first()).toHaveText('المعاينة');
    expect(await page.evaluate(() => window.fake.links())).toEqual([]);
    // "Details" opens the full page.
    await expect(page.locator('#set-update-news')).toHaveText('التفاصيل');
    await page.locator('#set-update-news').click();
    expect(await page.evaluate(() => window.fake.links())).toEqual([
      'https://github.com/qunaieer/rasf/releases/latest',
    ]);
  });

  test('a new version found in About is announced in the bar once Settings closes', async ({
    page,
  }) => {
    await start(page, { version: '1.0.1' });
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await page.locator('#first-run-updates-no').click();
    await page.evaluate(() =>
      (window.rasf.app as unknown as { showSettings(section: string): void }).showSettings('about'),
    );
    await page.locator('#set-check-updates').click();
    await expect(page.locator('#set-update-install')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#update-text')).toHaveText('A new version of Rasf is ready: 1.0.1');
  });

  test('Help opens the whole user guide in the language of the window', async ({ page }) => {
    await start(page, {});
    await page.locator('#first-run .first-run-choice[data-language="ar"]').click();
    await page.locator('#first-run-updates-no').click();
    await page.evaluate(() =>
      (window.rasf.app as unknown as { showSettings(section: string): void }).showSettings('help'),
    );
    await expect(page.locator('#set-help-guide')).toHaveText('دليل المستخدم الكامل');
    await page.locator('#set-help-guide').click();
    expect(await page.evaluate(() => window.fake.links())).toEqual([
      'https://github.com/qunaieer/rasf/blob/main/docs/guide/ar.md',
    ]);
  });

  test('a host that cannot look asks nothing and shows no setting', async ({ page }) => {
    await installFakeHost(page);
    await load(page);
    await page.locator('#first-run .first-run-choice[data-language="en"]').click();
    await expect(page.locator('#first-run-updates')).toHaveCount(0);
    await page.evaluate(() =>
      (window.rasf.app as unknown as { showSettings(section: string): void }).showSettings(
        'editing',
      ),
    );
    await expect(page.locator('#set-checkUpdates')).toBeHidden();
  });
});
