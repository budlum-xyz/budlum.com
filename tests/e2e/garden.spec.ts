import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './garden.fixtures';

const passphrase = 'a browser-only test passphrase';
test.setTimeout(90_000);

async function profile(page: Page, name: string) {
  await page.goto('garden/');
  await page.getByLabel('Display name', { exact: true }).fill(name);
  await page.getByLabel('Create a passphrase', { exact: true }).fill(passphrase);
  await page.getByLabel('Confirm passphrase', { exact: true }).fill(passphrase);
  await page.getByRole('button', { name: 'Create my profile' }).click();
  await expect(page.getByRole('heading', { name: 'Your spaces' })).toBeVisible();
}
async function unlock(page: Page) {
  await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await page.getByRole('button', { name: 'Unlock Garden' }).click();
  await expect(page.getByRole('heading', { name: 'Your spaces' })).toBeVisible();
}
async function create(page: Page, name = 'Evening Garden', approval = false) {
  await page.getByRole('button', { name: 'Create a Garden', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a Garden' });
  await dialog.getByLabel('Garden name').fill(name);
  if (approval) await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Create Garden', exact: true }).click();
  await expect(page.locator('.gd-room-status').getByRole('status')).toHaveText('Hosting');
}
async function invitation(page: Page) {
  await page.getByRole('button', { name: 'Invite people' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite your people' });
  await expect(dialog.getByLabel('Invitation link')).toHaveValue(/^https?:\/\/.+#invite=/);
  const value = await dialog.getByLabel('Invitation link').inputValue();
  await expect(dialog.getByRole('img', { name: 'Garden Web invitation QR code' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  return value;
}
async function join(page: Page, link: string, wait = true) {
  await page.getByRole('button', { name: 'Join a Garden', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Join a Garden' });
  await dialog.getByLabel('Invitation', { exact: true }).fill(link);
  await dialog.getByRole('button', { name: 'Join Garden', exact: true }).click();
  if (wait) await expect(page.locator('.gd-room-status').getByRole('status')).toHaveText('Connected');
}
async function send(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.gd-entry').filter({ hasText: text })).toHaveCount(1);
}
async function confirm(page: Page, action: () => Promise<unknown>) {
  page.once('dialog', (dialog) => { void dialog.accept(); });
  await action();
}
async function photo(page: Page, buffer: Buffer, caption: string) {
  await page.locator('input[type="file"]').setInputFiles({ name: 'shared-sample.png', mimeType: 'image/png', buffer });
  await expect(page.getByRole('img', { name: 'Image ready to share' })).toBeVisible();
  await send(page, caption);
}
async function assertAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })) }))).toEqual([]);
}

test('independent browsers exchange real messages, replies, posts and a chunked image', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  const errors: string[] = [];
  for (const page of [host, guest]) page.on('pageerror', (error) => errors.push(error.message));
  await profile(host, 'Host');
  await create(host);
  await expect(host.getByRole('heading', { name: 'Say the first hello.' })).toBeVisible();
  await expect(host.getByRole('button', { name: 'Load earlier content' })).toHaveCount(0);
  const link = await invitation(host);
  expect(new URL(link).search).toBe('');
  await profile(guest, 'Guest');
  await join(guest, link);
  await expect(host.locator('.gd-room-status')).toContainText('2 online');
  await send(host, 'Hello from the hosting browser.');
  await expect(guest.getByText('Hello from the hosting browser.', { exact: true })).toBeVisible();
  await send(guest, 'A reply from a separate identity.');
  const received = host.locator('.gd-entry').filter({ hasText: 'A reply from a separate identity.' });
  await expect(received).toBeVisible();
  await received.getByRole('button', { name: 'Reply', exact: true }).click();
  await send(host, 'Keeping the conversation in context.');
  await expect(guest.locator('.gd-entry').filter({ hasText: 'Keeping the conversation in context.' }).locator('.gd-quote')).toContainText('A reply from a separate identity.');
  await host.getByRole('button', { name: 'Posts', exact: true }).click();
  await host.getByRole('button', { name: 'Write a post' }).click();
  await host.getByLabel('Your post', { exact: true }).fill('An idea worth keeping together.');
  await host.getByRole('button', { name: 'Publish post' }).click();
  await guest.getByRole('button', { name: 'Posts', exact: true }).click();
  await expect(guest.getByText('An idea worth keeping together.', { exact: true })).toBeVisible();
  const png = Buffer.from(await guest.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 320;
    const context = canvas.getContext('2d')!;
    const pixels = context.createImageData(320, 320);
    let state = 2463534242;
    for (let i = 0; i < pixels.data.length; i += 4) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = state & 255; pixels.data[i + 1] = (state >>> 8) & 255; pixels.data[i + 2] = (state >>> 16) & 255; pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  expect(png.length).toBeGreaterThan(48 * 1024);
  await photo(guest, png, 'A photo sent in multiple parts.');
  await host.getByRole('button', { name: 'Photos', exact: true }).click();
  await host.getByRole('button', { name: 'Open shared image' }).click();
  const lightbox = host.getByRole('dialog', { name: 'shared-sample.png' });
  await expect(lightbox.getByRole('img')).toBeVisible();
  expect(await lightbox.getByRole('img').evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth)).toBe(320);
  const downloading = host.waitForEvent('download');
  await lightbox.getByRole('button', { name: 'Download image' }).click();
  const downloaded = await downloading;
  expect(await readFile((await downloaded.path())!)).toEqual(png);
  await lightbox.getByRole('button', { name: 'Close dialog' }).click();
  await host.getByRole('button', { name: 'Chat', exact: true }).click();
  await host.getByRole('textbox', { name: 'Search this Garden' }).fill('separate identity');
  await expect(host.locator('.gd-entry')).toHaveCount(1);
  await expect(host.getByRole('button', { name: 'Load earlier content' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('saved content and queued messages survive locking, reload and host reconnection', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host);
  const link = await invitation(host);
  await profile(guest, 'Guest'); await join(guest, link);
  await send(host, 'Already shared before disconnecting.');
  await expect(guest.getByText('Already shared before disconnecting.', { exact: true })).toBeVisible();
  await confirm(host, () => host.getByRole('button', { name: 'Pause hosting' }).click());
  await expect(guest.locator('.gd-room-status').getByRole('status')).toHaveText('Waiting for host');
  await send(guest, 'Saved offline, delivered when the host returns.');
  await expect(guest.getByText('Waiting to share', { exact: true })).toBeVisible();
  await guest.reload();
  await unlock(guest);
  await guest.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(guest.getByText('Saved offline, delivered when the host returns.', { exact: true })).toBeVisible();
  await host.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(host.locator('.gd-room-status').getByRole('status')).toHaveText('Hosting');
  await expect(guest.locator('.gd-room-status').getByRole('status')).toHaveText('Connected', { timeout: 25_000 });
  await expect(host.locator('.gd-entry').filter({ hasText: 'Saved offline, delivered when the host returns.' })).toHaveCount(1);
  await expect(guest.getByText('Waiting to share', { exact: true })).toHaveCount(0);
  await guest.getByRole('button', { name: 'Your profile', exact: true }).click();
  await guest.getByRole('dialog').getByLabel('Display name').fill('Renamed member');
  await guest.getByRole('button', { name: 'Save name' }).click();
  await expect(guest.getByText('Profile updated.')).toBeVisible();
  await guest.getByRole('button', { name: 'Close dialog' }).click();
  await host.getByRole('button', { name: 'People', exact: true }).click();
  await expect(host.getByText('Renamed member', { exact: true })).toBeVisible();
  await guest.getByRole('button', { name: 'Lock Garden' }).click();
  await expect(guest.getByRole('heading', { name: 'Welcome back, Renamed member.' })).toBeVisible();
  await expect(guest.getByText('Saved offline, delivered when the host returns.', { exact: true })).toHaveCount(0);
});

test('an encrypted backup restores the actual profile, messages and photos in a fresh browser', async ({ gardens }) => {
  const original = await gardens.newContext();
  const host = await original.newPage();
  await profile(host, 'Backup owner'); await create(host, 'Restored Garden');
  await send(host, 'This private message belongs in the backup.');
  const png = await readFile(new URL('../../public/assets/grid-idle.png', import.meta.url));
  await photo(host, png, 'A restored private photo.');
  await host.getByRole('button', { name: 'Your profile', exact: true }).click();
  const downloading = host.waitForEvent('download');
  await host.getByRole('button', { name: 'Download encrypted backup' }).click();
  const download = await downloading;
  const backup = await readFile((await download.path())!);
  expect(backup.toString()).not.toContain('This private message belongs in the backup.');
  expect(backup.toString()).not.toContain('Restored Garden');
  await original.close();
  const restored = await (await gardens.newContext()).newPage();
  await restored.goto('garden/');
  await restored.locator('input[type="file"]').setInputFiles({ name: 'garden-backup.json', mimeType: 'application/json', buffer: backup });
  await restored.getByLabel('Passphrase', { exact: true }).fill('incorrect test passphrase');
  await restored.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(restored.getByRole('alert')).toContainText('could not be unlocked');
  await restored.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await restored.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(restored.getByRole('heading', { name: 'Restored Garden' })).toBeVisible();
  await restored.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(restored.locator('.gd-room-status').getByRole('status')).toHaveText('Hosting');
  await expect(restored.getByText('This private message belongs in the backup.', { exact: true })).toBeVisible();
  await expect(restored.getByRole('button', { name: 'Open shared image' })).toBeVisible();
  const guest = await (await gardens.newContext()).newPage();
  await profile(guest, 'New member'); await join(guest, await invitation(restored));
  await expect(guest.getByText('This private message belongs in the backup.', { exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Open shared image' })).toBeVisible();
  await send(guest, 'The restored host can welcome people.');
  await expect(restored.getByText('The restored host can welcome people.', { exact: true })).toBeVisible();
});

test('approval, invitation replacement, decline and member removal enforce real access', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const member = await (await gardens.newContext()).newPage();
  const newcomer = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host, 'By invitation', true);
  const original = await invitation(host);
  await send(host, 'Only admitted members receive this.');
  await profile(member, 'Member One'); await join(member, original, false);
  await expect(member.getByText('Waiting for the host to approve your request.')).toBeVisible();
  await expect(member.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await expect(member.getByText('Only admitted members receive this.', { exact: true })).toHaveCount(0);
  await host.getByRole('button', { name: /^People/ }).click();
  await host.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(member.locator('.gd-room-status').getByRole('status')).toHaveText('Connected');
  await expect(member.getByText('Only admitted members receive this.', { exact: true })).toBeVisible();
  await host.getByRole('button', { name: 'Settings', exact: true }).click();
  await confirm(host, () => host.getByRole('button', { name: 'Reset invitation' }).click());
  await expect(host.getByText('The previous invitation is no longer valid for new members.')).toBeVisible();
  await expect(member.locator('.gd-room-status').getByRole('status')).toHaveText('Connected');
  await profile(newcomer, 'Newcomer'); await join(newcomer, original, false);
  await expect(newcomer.getByRole('alert')).toContainText('Ask the host for a new invitation.');
  await expect(newcomer.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await newcomer.getByRole('button', { name: 'Leave session' }).click();
  const replacement = await invitation(host);
  expect(replacement).not.toBe(original);
  await join(newcomer, replacement, false);
  await expect(newcomer.getByText('Waiting for the host to approve your request.')).toBeVisible();
  await host.getByRole('button', { name: /^People/ }).click();
  await host.getByRole('button', { name: 'Decline Newcomer', exact: true }).click();
  await expect(newcomer.getByRole('alert')).toContainText('The host declined this request.');
  const person = host.locator('.gd-person').filter({ hasText: 'Member One' });
  await confirm(host, () => person.getByRole('button', { name: 'Remove', exact: true }).click());
  await expect(member.getByRole('alert')).toContainText('removed your access');
  await expect(member.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await member.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(member.getByRole('alert')).toContainText('membership is no longer active');
  await expect(person).toHaveCount(0);
  await expect(member.getByText('Only admitted members receive this.', { exact: true })).toBeVisible();
});

test('a second tab cannot publish or manage the same profile until the active tab closes', async ({ gardens }) => {
  const context = await gardens.newContext();
  const first = await context.newPage();
  await profile(first, 'Host'); await create(first, 'One active session');
  const second = await context.newPage();
  await second.goto('garden/'); await unlock(second);
  await second.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(second.getByRole('alert')).toContainText('already open in another tab');
  await expect(second.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await expect(second.getByRole('button', { name: 'Invite people' })).toBeDisabled();
  await first.close();
  await second.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(second.locator('.gd-room-status').getByRole('status')).toHaveText('Hosting');
  await send(second, 'The released session can be resumed.');
});

test('an invitation fragment is removed before creating a local profile', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host);
  const link = await invitation(host);
  const guest = await (await gardens.newContext()).newPage();
  await guest.goto(link);
  await expect(guest).toHaveURL(/\/garden\/$/);
  await guest.getByLabel('Display name', { exact: true }).fill('Invited member');
  await guest.getByLabel('Create a passphrase', { exact: true }).fill(passphrase);
  await guest.getByLabel('Confirm passphrase', { exact: true }).fill(passphrase);
  await guest.getByRole('button', { name: 'Create my profile' }).click();
  const dialog = guest.getByRole('dialog', { name: 'Join a Garden' });
  await expect(dialog.getByLabel('Invitation', { exact: true })).toHaveValue(/^garden-web:/);
  await dialog.getByRole('button', { name: 'Join Garden', exact: true }).click();
  await expect(guest.locator('.gd-room-status').getByRole('status')).toHaveText('Connected');
});

test('renaming, native-invitation rejection, wrong passphrases and local removal behave as labeled', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host);
  await profile(guest, 'Guest');
  await guest.getByRole('button', { name: 'Join a Garden', exact: true }).click();
  await guest.getByLabel('Invitation', { exact: true }).fill('budlum-garden:1?example');
  await guest.getByRole('button', { name: 'Join Garden', exact: true }).click();
  await expect(guest.getByRole('alert')).toContainText('Android Garden invitation');
  await guest.getByRole('button', { name: 'Close dialog' }).click();
  await join(guest, await invitation(host));
  await send(host, 'Keep the shared copy.');
  await host.getByRole('button', { name: 'Settings', exact: true }).click();
  await host.getByLabel('Garden name').fill('A new Garden name');
  await host.getByRole('button', { name: 'Save settings', exact: true }).click();
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText('A new Garden name');
  await guest.getByRole('button', { name: 'Lock Garden' }).click();
  await guest.getByLabel('Passphrase', { exact: true }).fill('incorrect test passphrase');
  await guest.getByRole('button', { name: 'Unlock Garden' }).click();
  await expect(guest.getByRole('alert')).toContainText('Could not unlock Garden');
  await expect(guest.getByText('Keep the shared copy.', { exact: true })).toHaveCount(0);
  await unlock(guest);
  const remove = guest.getByRole('button', { name: 'Remove A new Garden name from this device', exact: true });
  await remove.click();
  await guest.getByRole('button', { name: 'Keep Garden', exact: true }).click();
  await expect(guest.getByRole('heading', { name: 'A new Garden name' })).toBeVisible();
  await remove.click();
  await guest.getByRole('button', { name: 'Remove from this device', exact: true }).click();
  await expect(guest.getByRole('heading', { name: 'Make a little space.' })).toBeVisible();
  await host.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(host.getByText('Keep the shared copy.', { exact: true })).toBeVisible();
  await expect(host.locator('.gd-room-status').getByRole('status')).toHaveText('Hosting');
});

test('history is paginated without duplicate messages or a permanent earlier-content button', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host);
  for (let number = 1; number <= 55; number++) await send(host, `History message ${String(number).padStart(2, '0')}`);
  await profile(guest, 'Guest'); await join(guest, await invitation(host));
  await expect(guest.locator('.gd-entry')).toHaveCount(50);
  await expect(guest.getByText('History message 01', { exact: true })).toHaveCount(0);
  await guest.getByRole('button', { name: 'Load earlier content' }).click();
  await expect(guest.locator('.gd-entry')).toHaveCount(55);
  await expect(guest.getByText('History message 01', { exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Load earlier content' })).toHaveCount(0);
});

test('a restored duplicate host cannot take over a Garden that is still open elsewhere', async ({ gardens }) => {
  const firstContext = await gardens.newContext();
  const first = await firstContext.newPage();
  await profile(first, 'Host'); await create(first, 'One hosting device');
  await first.getByRole('button', { name: 'Your profile', exact: true }).click();
  const downloading = first.waitForEvent('download');
  await first.getByRole('button', { name: 'Download encrypted backup' }).click();
  const downloaded = await downloading;
  const buffer = await readFile((await downloaded.path())!);
  const duplicate = await (await gardens.newContext()).newPage();
  await duplicate.goto('garden/');
  await duplicate.locator('input[type="file"]').setInputFiles({ name: 'garden-backup.json', mimeType: 'application/json', buffer });
  await duplicate.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await duplicate.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await duplicate.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(duplicate.getByRole('alert')).toContainText('already open on another device');
  await expect(duplicate.getByRole('button', { name: 'Invite people' })).toBeDisabled();
  await expect(duplicate.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await firstContext.close();
  await duplicate.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(duplicate.locator('.gd-room-status').getByRole('status')).toHaveText('Hosting');
  await send(duplicate, 'Hosting resumes after the other device closes.');
});

test('Garden screens are accessible and fit phone, tablet and short keyboard viewports', async ({ gardens }) => {
  const page = await (await gardens.newContext()).newPage();
  await page.goto('garden/');
  await expect(page.getByRole('heading', { name: 'Make yourself at home.' })).toBeVisible();
  await assertAccessible(page);
  await profile(page, 'Host');
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Create a Garden', exact: true }).click();
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await create(page);
  for (const section of ['Chat', 'Posts', 'Photos', 'People', 'Settings']) {
    await page.getByRole('button', { name: section, exact: true }).click();
    await assertAccessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Invite people' }).click();
  await expect(page.getByLabel('Invitation link')).toHaveValue(/#invite=/);
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  for (const width of [320, 390, 768, 1024]) for (const height of [900, 480]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth })), { message: `Garden fits a ${width} × ${height} viewport` }).toEqual({ viewport: width, document: width });
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send message' })).toBeInViewport();
  }
});
