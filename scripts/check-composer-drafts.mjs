/* global process, Buffer, console */
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { URL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const url = new URL('/?drafts=1', process.env.DRAFT_PREVIEW ?? 'http://127.0.0.1:4187').href;
const profile = await mkdtemp(join(process.cwd(), 'node_modules/.draft-browser-'));
const errors = [];
const launch = () =>
  chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    args: process.env.DRAFT_SINGLE_PROCESS ? ['--single-process', '--disable-breakpad'] : [],
    viewport: { width: 1280, height: 900 },
  });
let browser = await launch();
let page;

async function start() {
  page = browser.pages()[0];
  page.setDefaultTimeout(30000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
}

async function chat(name) {
  await page.getByRole('option', { name: new RegExp(name) }).dblclick();
  const pane = page.getByRole('tabpanel', { name: new RegExp(name) });
  const input = pane.getByRole('textbox', { name: 'Message', exact: true });
  await pane.getByText('Latest sent prompt', { exact: true }).waitFor();
  await pane.locator('textarea[aria-label="Message"]:enabled').waitFor();
  await input.focus();
  return { pane, input };
}

const draft = 'Draft line one\nDraft line two';
const attachment = (pane) => pane.getByRole('button', { name: /Remove.*A-148.txt/ });

try {
  await start();
  let { pane, input } = await chat('Inbox triage');
  const onlyRecovery = process.argv.includes('--ac3');
  if (onlyRecovery) {
    await input.fill(draft);
    await pane.getByTestId('attachment-input').setInputFiles({
      name: 'A-148.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('local attachment'),
    });
  } else {
    await pane.getByTestId('attachment-input').setInputFiles({
      name: 'A-148.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('local attachment'),
    });
    await input.fill(draft);
    await input.press('Home');
    await input.press('Home');
    await input.press('ArrowUp');
    assert.equal(await input.inputValue(), 'Latest sent prompt');
    await input.press('X');
    await input.press('ArrowDown');
    assert.equal(await input.inputValue(), draft, 'ArrowDown must restore the untouched draft');
    assert.equal(await attachment(pane).count(), 1);
    await input.press('Home');
    await input.press('Home');
    await input.press('ArrowUp');
    assert.equal(await input.inputValue(), 'XLatest sent prompt');
    await input.press('Home');
    await input.press('ArrowUp');
    assert.equal(await input.inputValue(), 'Older sent prompt');
    await input.press('ArrowDown');
    assert.equal(await input.inputValue(), 'XLatest sent prompt');
    await input.press('ArrowDown');
    assert.equal(await input.inputValue(), draft);
    console.log('AC-1 PASS: edited recall, multiple steps, multiline draft and attachment');
    if (!process.argv.includes('--ac1')) {
      const second = await chat('Angebot Kanzlei Weber');
      assert.equal(await second.input.inputValue(), '');
      await second.input.fill('Draft for the second session');
      ({ pane, input } = await chat('Inbox triage'));
      assert.equal(await input.inputValue(), draft);
      assert.equal(await attachment(pane).count(), 1);

      await page.reload();
      ({ pane, input } = await chat('Inbox triage'));
      assert.equal(await input.inputValue(), draft);
      assert.equal(await attachment(pane).count(), 1);

      await browser.close();
      browser = await launch();
      await start();
      ({ pane, input } = await chat('Inbox triage'));
      assert.equal(await input.inputValue(), draft);
      assert.equal(await attachment(pane).count(), 1);
      const reopenedSecond = await chat('Angebot Kanzlei Weber');
      assert.equal(await reopenedSecond.input.inputValue(), 'Draft for the second session');
      assert.equal(await attachment(reopenedSecond.pane).count(), 0);
      console.log('AC-2 PASS: isolation, reload and browser process restart with the same profile');

      ({ pane, input } = await chat('Inbox triage'));
    }
  }
  if (!process.argv.includes('--ac1')) {
    await input.press('ControlOrMeta+a');
    await input.press('Backspace');
    assert.equal(await input.inputValue(), '');
    await pane.getByRole('button', { name: 'Restore prompt', exact: true }).click();
    await pane
      .getByRole('group', { name: 'Restore prompt' })
      .getByRole('button', { name: /Draft line one/ })
      .click();
    assert.equal(await input.inputValue(), draft);
    assert.equal(await attachment(pane).count(), 1);
    await input.press('ControlOrMeta+a');
    await input.press('Y');
    assert.equal(await input.inputValue(), 'Y');
    await input.press('Alt+Shift+R');
    await page.keyboard.press('Enter');
    assert.equal(await input.inputValue(), draft);
    for (let i = 0; i <= 20; i++) await input.fill(`Version ${String(i).padStart(2, '0')}`);
    await input.press('Alt+Shift+R');
    const versions = pane.getByRole('group', { name: 'Restore prompt' }).getByRole('button');
    await versions.first().waitFor();
    assert.deepEqual(
      await versions.allTextContents(),
      Array.from({ length: 20 }, (_, i) => `Version ${String(19 - i).padStart(2, '0')}`)
    );
    if (process.env.DRAFT_SCREENSHOT) await page.screenshot({ path: process.env.DRAFT_SCREENSHOT });
    await versions.last().click();
    assert.equal(await input.inputValue(), 'Version 00');
    const other = await chat('Angebot Kanzlei Weber');
    await other.input.press('Alt+Shift+R');
    await other.pane.getByText('No previous prompt versions.').waitFor();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'New task', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const dispatch = dialog.getByRole('textbox').first();
    await dispatch.fill('New task draft');
    await dispatch.fill('');
    await dialog.getByRole('button', { name: 'Restore prompt', exact: true }).click();
    await dialog.getByRole('button', { name: 'New task draft', exact: true }).click();
    assert.equal(await dispatch.inputValue(), 'New task draft');
    await dispatch.fill('Replacement');
    await dispatch.press('Alt+Shift+R');
    await page.keyboard.press('Enter');
    assert.equal(await dispatch.inputValue(), 'New task draft');
    await page.reload();
    await page.getByRole('button', { name: 'New task', exact: true }).click();
    await dialog.locator('textarea:enabled').first().waitFor();
    assert.equal(await dispatch.inputValue(), 'New task draft');
    console.log('AC-3 PASS: click, keyboard, 20 versions, session isolation and task composer');

    await page.goto(new URL('/?drafts=1&fail=503', url).href);
    await page.getByText('HTTP 503', { exact: false }).first().waitFor();
    assert.deepEqual(errors, [], 'Browser console and uncaught exceptions');
    console.log('Preview 503 displayed; no browser console errors or uncaught exceptions');
  }
} finally {
  await browser.close();
}
