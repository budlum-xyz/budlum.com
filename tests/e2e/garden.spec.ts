import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './garden.fixtures';

const passphrase = 'a browser-only test passphrase';
test.setTimeout(120_000);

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
const status = (page: Page) => page.locator('.gd-room-status').getByRole('status');
async function create(page: Page, name = 'Evening Garden', approval = false) {
  await page.getByRole('button', { name: 'Create a Garden', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a Garden' });
  await dialog.getByLabel('Garden name').fill(name);
  if (approval) await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Create Garden', exact: true }).click();
  await expect(status(page)).toHaveText('Hosting');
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
  if (wait) await expect(status(page)).toHaveText('Connected', { timeout: 30_000 });
}
const entry = (page: Page, text: string) => page.locator('.gd-entry').filter({ hasText: text });
async function send(page: Page, text: string, final = true) {
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(entry(page, text)).toHaveCount(1);
  if (final) await expect(entry(page, text).getByRole('button', { name: /^Final in block \d+$/ })).toBeVisible({ timeout: 20_000 });
}
async function photo(page: Page, buffer: Buffer, caption: string) {
  await page.locator('input[type="file"]').setInputFiles({ name: 'shared-sample.png', mimeType: 'image/png', buffer });
  await expect(page.getByRole('img', { name: 'Image ready to share' })).toBeVisible();
  await send(page, caption);
}
async function backup(page: Page) {
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download encrypted backup' }).click();
  const buffer = await readFile((await (await downloading).path())!);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  return buffer;
}
async function restore(page: Page, buffer: Buffer) {
  await page.goto('garden/');
  await page.locator('input[type="file"]').setInputFiles({ name: 'garden-backup.json', mimeType: 'application/json', buffer });
  await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await page.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your spaces' })).toBeVisible();
}
async function assertAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })) }))).toEqual([]);
}
function noise(page: Page, size: number, seed: number) {
  return page.evaluate(({ size, seed }) => {
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
    const context = canvas.getContext('2d')!;
    const pixels = context.createImageData(size, size);
    let state = seed;
    for (let i = 0; i < pixels.data.length; i += 4) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = state & 255; pixels.data[i + 1] = (state >>> 8) & 255; pixels.data[i + 2] = (state >>> 16) & 255; pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  }, { size, seed }).then((value) => Buffer.from(value, 'base64'));
}

test('independent browsers validate one chain and exchange messages, replies, posts and a large image', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  const errors: string[] = [];
  for (const page of [host, guest]) page.on('pageerror', (error) => errors.push(error.message));
  await profile(host, 'Host');
  await create(host);
  await expect(host.getByRole('heading', { name: 'Say the first hello.' })).toBeVisible();
  const link = await invitation(host);
  expect(new URL(link).search).toBe('');
  await profile(guest, 'Guest');
  await join(guest, link);
  await expect(host.locator('.gd-room-status')).toContainText('2 online');
  await send(host, 'Hello from the first validator.');
  await expect(entry(guest, 'Hello from the first validator.').getByRole('button', { name: /^Final in block/ })).toBeVisible();
  await send(guest, 'A reply from a separate identity.');
  const received = entry(host, 'A reply from a separate identity.');
  await expect(received).toBeVisible();
  await received.getByRole('button', { name: 'Reply', exact: true }).click();
  await send(host, 'Keeping the conversation in context.');
  await expect(entry(guest, 'Keeping the conversation in context.').locator('.gd-quote')).toContainText('A reply from a separate identity.');
  await entry(guest, 'Keeping the conversation in context.').getByRole('button', { name: /^Final in block/ }).click();
  const finality = guest.getByRole('dialog', { name: 'Finality' });
  await expect(finality).toContainText('2 of 2');
  await expect(finality).toContainText(/Signed by(Host, Guest|Guest, Host)/);
  await finality.getByRole('button', { name: 'Close dialog' }).click();
  await host.getByRole('button', { name: 'Posts', exact: true }).click();
  await host.getByRole('button', { name: 'Write a post' }).click();
  await host.getByLabel('Your post', { exact: true }).fill('An idea worth keeping together.');
  await host.getByRole('button', { name: 'Publish post' }).click();
  await guest.getByRole('button', { name: 'Posts', exact: true }).click();
  await expect(guest.getByText('An idea worth keeping together.', { exact: true })).toBeVisible();
  await guest.getByRole('button', { name: 'Chat', exact: true }).click();
  const png = await noise(guest, 420, 2463534242);
  expect(png.length).toBeGreaterThan(400 * 1024);
  await photo(guest, png, 'A photo sent in multiple frames.');
  await host.getByRole('button', { name: 'Photos', exact: true }).click();
  await host.getByRole('button', { name: 'Open shared image' }).click();
  const lightbox = host.getByRole('dialog', { name: 'A photo sent in multiple frames.' });
  await expect(lightbox.getByRole('img')).toBeVisible();
  expect(await lightbox.getByRole('img').evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth)).toBe(420);
  const downloading = host.waitForEvent('download');
  await lightbox.getByRole('button', { name: 'Download image' }).click();
  expect(await readFile((await (await downloading).path())!)).toEqual(png);
  await lightbox.getByRole('button', { name: 'Close dialog' }).click();
  await host.getByRole('button', { name: 'Chain', exact: true }).click();
  await expect(host.locator('.gd-trace')).toContainText('2 active');
  await host.getByRole('button', { name: 'Chat', exact: true }).click();
  await host.getByRole('textbox', { name: 'Search this Garden' }).fill('separate identity');
  await expect(host.locator('.gd-entry')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('any member invites the next one, and the chain keeps working while a member is away', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const ada = await (await gardens.newContext()).newPage();
  const bo = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host, 'Three validators');
  await profile(ada, 'Ada'); await join(ada, await invitation(host));
  await send(ada, 'Ada invites the next member.');
  const fromAda = await invitation(ada);
  await profile(bo, 'Bo'); await join(bo, fromAda);
  await expect(bo.getByText('Ada invites the next member.', { exact: true })).toBeVisible();
  await expect(host.locator('.gd-room-status')).toContainText('3 online');
  await send(bo, 'Final with three signatures.');
  await entry(host, 'Final with three signatures.').getByRole('button', { name: /^Final in block/ }).click();
  await expect(host.getByRole('dialog', { name: 'Finality' })).toContainText('3 of 3');
  await host.getByRole('button', { name: 'Close dialog' }).click();
  await ada.getByRole('button', { name: 'Lock Garden' }).click();
  await send(bo, 'Final once Ada is reported away.', false);
  await expect(entry(host, 'Final once Ada is reported away.').getByRole('button', { name: /^Final in block/ })).toBeVisible({ timeout: 60_000 });
  await host.getByRole('button', { name: 'People', exact: true }).click();
  await expect(host.locator('.gd-person').filter({ hasText: 'Ada' })).toContainText('Away');
  await unlock(ada);
  await ada.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(status(ada)).toHaveText('Connected', { timeout: 30_000 });
  await expect(ada.getByText('Final once Ada is reported away.', { exact: true })).toBeVisible();
  await expect(host.locator('.gd-person').filter({ hasText: 'Ada' })).toContainText('Online', { timeout: 30_000 });
});

test('while the host is away nothing new becomes final, and it all finalizes when the host returns', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host);
  await profile(guest, 'Guest'); await join(guest, await invitation(host));
  await send(host, 'Already final before the host left.');
  await expect(guest.getByText('Already final before the host left.', { exact: true })).toBeVisible();
  await host.getByRole('button', { name: 'Lock Garden' }).click();
  await expect(status(guest)).toHaveText('Waiting for host', { timeout: 30_000 });
  await send(guest, 'Signed while the host is away.', false);
  await expect(entry(guest, 'Signed while the host is away.')).toContainText('Waiting for finality');
  await guest.reload();
  await unlock(guest);
  await guest.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(entry(guest, 'Signed while the host is away.')).toContainText('Waiting for finality');
  await unlock(host);
  await host.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(status(host)).toHaveText('Hosting');
  await expect(entry(host, 'Signed while the host is away.').getByRole('button', { name: /^Final in block/ })).toBeVisible({ timeout: 40_000 });
  await expect(entry(guest, 'Signed while the host is away.').getByRole('button', { name: /^Final in block/ })).toBeVisible({ timeout: 20_000 });
  await expect(status(guest)).toHaveText('Connected');
});

test('an encrypted backup restores the identity and the verified chain in a fresh browser', async ({ gardens }) => {
  const original = await gardens.newContext();
  const host = await original.newPage();
  await profile(host, 'Backup owner'); await create(host, 'Restored Garden');
  await send(host, 'This private message belongs in the backup.');
  const png = await readFile(new URL('../../public/assets/grid-idle.png', import.meta.url));
  await photo(host, png, 'A restored private photo.');
  const buffer = await backup(host);
  expect(buffer.toString()).not.toContain('This private message belongs in the backup.');
  expect(buffer.toString()).not.toContain('Restored Garden');
  await original.close();
  const restored = await (await gardens.newContext()).newPage();
  await restored.goto('garden/');
  await restored.locator('input[type="file"]').setInputFiles({ name: 'garden-backup.json', mimeType: 'application/json', buffer });
  await restored.getByLabel('Passphrase', { exact: true }).fill('incorrect test passphrase');
  await restored.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(restored.getByRole('alert')).toContainText('could not be unlocked');
  await restored.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await restored.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(restored.getByRole('heading', { name: 'Restored Garden' })).toBeVisible();
  await restored.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(status(restored)).toHaveText('Hosting');
  await expect(restored.getByText('This private message belongs in the backup.', { exact: true })).toBeVisible();
  await expect(restored.getByRole('button', { name: 'Open shared image' })).toBeVisible();
  const guest = await (await gardens.newContext()).newPage();
  await profile(guest, 'New member'); await join(guest, await invitation(restored));
  await expect(guest.getByText('This private message belongs in the backup.', { exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Open shared image' })).toBeVisible();
  await send(guest, 'The restored host can welcome people.');
  await expect(restored.getByText('The restored host can welcome people.', { exact: true })).toBeVisible();
});

test('host approval keeps newcomers waiting until the host approves or declines them', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const member = await (await gardens.newContext()).newPage();
  const newcomer = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host, 'By invitation', true);
  const link = await invitation(host);
  await send(host, 'Only admitted members read this.');
  await profile(member, 'Member One'); await join(member, link, false);
  await expect(status(member)).toHaveText('Waiting for approval', { timeout: 30_000 });
  await expect(member.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await expect(member.getByText('Only admitted members read this.', { exact: true })).toHaveCount(0);
  await host.getByRole('button', { name: /^People/ }).click();
  await host.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(status(member)).toHaveText('Connected', { timeout: 30_000 });
  await expect(member.getByText('Only admitted members read this.', { exact: true })).toBeVisible();
  await profile(newcomer, 'Newcomer'); await join(newcomer, link, false);
  await expect(status(newcomer)).toHaveText('Waiting for approval', { timeout: 30_000 });
  await host.getByRole('button', { name: 'Decline Newcomer', exact: true }).click();
  await expect(status(newcomer)).toHaveText('Request declined', { timeout: 30_000 });
  await expect(newcomer.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await expect(newcomer.getByText('Only admitted members read this.', { exact: true })).toHaveCount(0);
});

test('leaving signs a departure the others see and removes the Garden from the device', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host, 'Goodbye test');
  await profile(guest, 'Guest'); await join(guest, await invitation(host));
  await send(guest, 'Leaving soon.');
  await guest.getByRole('button', { name: 'Chain', exact: true }).click();
  await guest.locator('.gd-settings').getByRole('button', { name: 'Leave Garden' }).click();
  await guest.getByRole('dialog', { name: 'Leave this Garden?' }).getByRole('button', { name: 'Leave Garden' }).click();
  await expect(guest.getByRole('heading', { name: 'Make a little space.' })).toBeVisible({ timeout: 30_000 });
  await host.getByRole('button', { name: 'People', exact: true }).click();
  await expect(host.locator('.gd-person').filter({ hasText: 'Guest' })).toContainText('Left');
  await expect(host.locator('.gd-room-status')).toContainText('1 online');
  await host.getByRole('button', { name: 'Chat', exact: true }).click();
  await send(host, 'Still final with the host alone.');
});

test('a second tab or a restored copy cannot act for the same profile while it is open elsewhere', async ({ gardens }) => {
  const context = await gardens.newContext();
  const first = await context.newPage();
  await profile(first, 'Host'); await create(first, 'One active session');
  const second = await context.newPage();
  await second.goto('garden/'); await unlock(second);
  await second.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(second.getByRole('alert')).toContainText('another tab');
  await expect(second.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  const buffer = await backup(first);
  const duplicate = await (await gardens.newContext()).newPage();
  await restore(duplicate, buffer);
  await duplicate.getByRole('button', { name: 'Open Garden', exact: true }).click();
  await expect(duplicate.getByRole('alert')).toContainText('another device', { timeout: 30_000 });
  await expect(duplicate.getByRole('textbox', { name: 'Message', exact: true })).toBeDisabled();
  await duplicate.close();
  await first.close();
  await second.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(status(second)).toHaveText('Hosting', { timeout: 30_000 });
  await send(second, 'The released profile can be resumed.');
});

test('an invitation fragment is removed from the address and opens the join dialog after sign-up', async ({ gardens }) => {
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
  await expect(dialog.getByText(/^Garden 4741[a-f0-9]{12}$/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Join Garden', exact: true }).click();
  await expect(status(guest)).toHaveText('Connected', { timeout: 30_000 });
});

test('native invitations, wrong passphrases and removing a Garden from one device behave as labeled', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host, 'Shared Garden');
  await profile(guest, 'Guest');
  await guest.getByRole('button', { name: 'Join a Garden', exact: true }).click();
  await guest.getByLabel('Invitation', { exact: true }).fill('budlum-garden:1?example');
  await guest.getByRole('button', { name: 'Join Garden', exact: true }).click();
  await expect(guest.getByRole('alert')).toContainText('Android Garden invitation');
  await guest.getByRole('button', { name: 'Close dialog' }).click();
  await join(guest, await invitation(host));
  await send(host, 'Keep the shared copy.');
  await expect(guest.getByText('Keep the shared copy.', { exact: true })).toBeVisible();
  await guest.getByRole('button', { name: 'Lock Garden' }).click();
  await guest.getByLabel('Passphrase', { exact: true }).fill('incorrect test passphrase');
  await guest.getByRole('button', { name: 'Unlock Garden' }).click();
  await expect(guest.getByRole('alert')).toContainText('Could not unlock Garden');
  await unlock(guest);
  const remove = guest.getByRole('button', { name: 'Remove Shared Garden from this device', exact: true });
  await remove.click();
  await guest.getByRole('button', { name: 'Keep Garden', exact: true }).click();
  await expect(guest.getByRole('heading', { name: 'Shared Garden' })).toBeVisible();
  await remove.click();
  await guest.getByRole('button', { name: 'Remove from this device', exact: true }).click();
  await expect(guest.getByRole('heading', { name: 'Make a little space.' })).toBeVisible();
  await expect(host.getByText('Keep the shared copy.', { exact: true })).toBeVisible();
  await expect(status(host)).toHaveText('Hosting');
});

test('a late member syncs a long history and pages through it', async ({ gardens }) => {
  const host = await (await gardens.newContext()).newPage();
  const guest = await (await gardens.newContext()).newPage();
  await profile(host, 'Host'); await create(host);
  for (let number = 1; number <= 105; number++) await send(host, `History message ${String(number).padStart(3, '0')}`, number % 15 === 0);
  await expect(entry(host, 'History message 105').getByRole('button', { name: /^Final in block/ })).toBeVisible();
  await profile(guest, 'Guest'); await join(guest, await invitation(host));
  await expect(guest.getByText('History message 105', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(guest.locator('.gd-entry')).toHaveCount(100);
  await expect(guest.getByText('History message 001', { exact: true })).toHaveCount(0);
  await guest.getByRole('button', { name: 'Load earlier content' }).click();
  await expect(guest.locator('.gd-entry')).toHaveCount(105);
  await expect(guest.getByText('History message 001', { exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Load earlier content' })).toHaveCount(0);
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
  await send(page, 'A message to look at.');
  for (const section of ['Chat', 'Posts', 'Photos', 'People', 'Chain']) {
    await page.getByRole('button', { name: section, exact: true }).click();
    await assertAccessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Invite people' }).click();
  await expect(page.getByLabel('Invitation link')).toHaveValue(/#invite=/);
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await entry(page, 'A message to look at.').getByRole('button', { name: /^Final in block/ }).click();
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Your profile', exact: true }).click();
  await assertAccessible(page);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  for (const width of [320, 390, 768, 1024]) for (const height of [900, 480]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth })), { message: `Garden fits a ${width} × ${height} viewport` }).toEqual({ viewport: width, document: width });
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send message' })).toBeInViewport();
  }
});
