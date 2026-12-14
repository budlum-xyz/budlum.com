import type { BrowserContext, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import jsQR from 'jsqr';
import { test, expect, type Gardens } from './garden.fixtures';

/** Short Garden timers, so a test sees rounds, absences and repairs within seconds. */
const FAST = { roundMs: 300, presenceIntervalMs: 300, hostTimeoutMs: 2500, suspendAfterMs: 6000 };
type Member = { context: BrowserContext; page: Page };
type NodeView = {
  snapshot: { me: string; height: number; membership: string; status: string; counters: { heldSymbols: number; executedBlocks: number; servedSymbols: number }; storage: { repairing: number }; entries: { contentId: string; text: string | null; stage: string }[]; validators: { key: string; status: string }[] };
  settled: boolean; objectText: (cid: string) => Promise<string>;
};
declare global { interface Window { __gardenLimits?: Record<string, unknown>; __gardenNode?: NodeView } }

test.setTimeout(180_000);
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'desktop' && !testInfo.title.startsWith('garden_first_run'), 'Multi-validator scenarios run once, on the desktop project.'); });

const status = (page: Page) => page.locator('.gd-room-status').getByRole('status');
const node = <T>(page: Page, read: (view: NodeView) => T | Promise<T>) => page.evaluate(`(async () => (${read.toString()})(window.__gardenNode))()`) as Promise<T>;

async function device(gardens: Gardens, limits: Record<string, unknown> = {}) {
  const context = await gardens.newContext();
  await context.addInitScript((value) => { window.__gardenLimits = value; }, { ...FAST, ...limits });
  return { context, page: await context.newPage() };
}
/** Open Garden on a fresh device: it tests itself, starts a Garden and shows the invitation. */
async function host(gardens: Gardens, limits: Record<string, unknown> = {}): Promise<Member> {
  const member = await device(gardens, limits);
  await member.page.goto('garden/');
  const dialog = member.page.getByRole('dialog', { name: 'Invite your people' });
  await expect(dialog.getByLabel('Invitation link')).toHaveValue(/#join=/, { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(status(member.page)).toHaveText('Hosting');
  return member;
}
/** A signed invitation from `member`, for up to `uses` people. */
async function invitation(member: Member, uses: 'One person' | 'Up to 2' | 'Up to 5' | RegExp = /^Up to \d+$/) {
  await member.page.getByRole('button', { name: 'Invite people' }).click();
  const dialog = member.page.getByRole('dialog', { name: 'Invite your people' });
  const select = dialog.getByLabel('How many people may use it');
  const options = await select.locator('option').allTextContents();
  await select.selectOption({ label: typeof uses === 'string' ? uses : options.filter((option) => uses.test(option)).at(-1)! });
  await expect(dialog.getByLabel('Invitation link')).toHaveValue(/#join=/);
  const link = await dialog.getByLabel('Invitation link').inputValue();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  return link;
}
async function join(gardens: Gardens, link: string, wait = true): Promise<Member> {
  const member = await device(gardens);
  await member.page.goto(link);
  await expect(member.page.getByRole('heading', { name: 'Join this Garden?' })).toBeVisible({ timeout: 30_000 });
  await member.page.getByRole('button', { name: 'Join Garden', exact: true }).click();
  if (wait) await expect(status(member.page)).toHaveText('Connected', { timeout: 45_000 });
  return member;
}
const entry = (page: Page, text: string) => page.locator('.gd-entry').filter({ hasText: text });
async function send(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(entry(page, text).getByRole('button', { name: /^Final in block \d+$/ })).toBeVisible({ timeout: 30_000 });
}
/** Read a QR code image the page shows, the way a camera would: from its pixels. */
async function decodeQr(page: Page, src: string) {
  const image = await page.evaluate(async (url) => {
    const element = new Image(); element.src = url; await element.decode();
    const canvas = document.createElement('canvas'); canvas.width = element.naturalWidth; canvas.height = element.naturalHeight;
    const context = canvas.getContext('2d')!; context.drawImage(element, 0, 0);
    return { width: canvas.width, height: canvas.height, data: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data) };
  }, src);
  return jsQR(Uint8ClampedArray.from(image.data), image.width, image.height)?.data ?? null;
}
async function storedRecords(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve, reject) => {
    const request = indexedDB.open('budlum-garden');
    request.onerror = () => reject(new Error('no database'));
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['keys', 'records'], 'readonly');
      const keys = transaction.objectStore('keys').getAllKeys();
      const records = transaction.objectStore('records').count();
      transaction.oncomplete = () => { db.close(); resolve(records.result + (keys.result as string[]).filter((key) => key !== 'settings').length); };
    };
  }));
}

test('garden_first_run: a fresh device tests itself, starts a Garden and its QR code carries the invitation link', async ({ gardens }) => {
  const member = await device(gardens);
  await member.page.goto('garden/');
  const dialog = member.page.getByRole('dialog', { name: 'Invite your people' });
  await expect(dialog.getByLabel('Invitation link')).toHaveValue(/#join=/, { timeout: 30_000 });
  const link = await dialog.getByLabel('Invitation link').inputValue();
  const qr = await dialog.getByRole('img', { name: 'Garden invitation QR code' }).getAttribute('src');
  expect(await decodeQr(member.page, qr!)).toBe(link);
  expect(Buffer.byteLength(link)).toBeLessThanOrEqual(640);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await member.page.getByRole('button', { name: 'Status', exact: true }).click();
  await member.page.getByRole('button', { name: 'Run self-test' }).click();
  for (const step of ['storage', 'keys', 'channel', 'bud']) await expect(member.page.locator(`[data-step="${step}"]`)).toHaveAttribute('data-ok', 'true', { timeout: 15_000 });
});

test('garden_invite_any_validator and garden_every_validator_works: a member invites the next, and every validator holds, executes and serves', async ({ gardens }) => {
  const first = await host(gardens);
  const ada = await join(gardens, await invitation(first, 'One person'));
  const bo = await join(gardens, await invitation(ada, 'One person'));
  await send(ada.page, 'Hello from Ada');
  await send(bo.page, 'Hello from Bo');
  await send(first.page, 'Hello from the host');
  for (const member of [first, ada, bo]) for (const text of ['Hello from Ada', 'Hello from Bo', 'Hello from the host']) await expect(entry(member.page, text)).toBeVisible({ timeout: 30_000 });
  for (const member of [first, ada, bo]) {
    await expect.poll(() => node(member.page, (view) => view.snapshot.counters), { timeout: 60_000 }).toEqual({
      heldSymbols: expect.any(Number), executedBlocks: expect.any(Number), servedSymbols: expect.any(Number),
    });
    await expect.poll(async () => { const counters = await node(member.page, (view) => view.snapshot.counters); return Math.min(counters.heldSymbols, counters.executedBlocks, counters.servedSymbols); }, { timeout: 60_000 }).toBeGreaterThan(0);
  }
  await expect(bo.page.locator('.gd-room-main')).toBeVisible();
  const result = await new AxeBuilder({ page: bo.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
});

test('garden_storage_all_parts: a Garden run calls every B.U.D. part from its production path', async ({ gardens }) => {
  const first = await host(gardens);
  const ada = await join(gardens, await invitation(first, 'Up to 2'));
  await join(gardens, await invitation(first, 'One person'));
  await send(ada.page, 'Every part of B.U.D.');
  const card = entry(first.page, 'Every part of B.U.D.');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.getByRole('button', { name: 'How this is kept' }).click();
  const dialog = first.page.getByRole('dialog', { name: 'How this is kept' });
  await dialog.getByRole('button', { name: 'Play QR video' }).click();
  await expect(dialog.getByRole('img', { name: /^QR video frame/ })).toBeVisible({ timeout: 30_000 });
  const saving = first.page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save text form' }).click();
  await saving;
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await first.page.getByRole('button', { name: 'Status', exact: true }).click();
  for (const part of ['compression', 'qrVideo', 'recipe', 'contentAddressing', 'erasureCoding', 'placement', 'encryption', 'codingAudit', 'repairTrigger', 'livingThreshold', 'textForm']) {
    await expect.poll(async () => Number(await first.page.locator(`[data-part="${part}"] b`).textContent()), { message: part, timeout: 30_000 }).toBeGreaterThan(0);
  }
});

test('garden_invite_rejected: a tampered invitation and a full Garden are refused, and the joiner sees why', async ({ gardens }) => {
  const first = await host(gardens, { maxValidators: 2, maxBlockTxs: 64 });
  const link = await invitation(first, 'Up to 2');
  await join(gardens, link);
  const late = await join(gardens, link, false);
  await expect(late.page.getByText(/cannot join: .*full/i)).toBeVisible({ timeout: 30_000 });
  const forged = await device(gardens);
  await forged.page.goto(link.replace('#join=A', '#join=B'));
  await expect(forged.page.getByRole('alert')).toContainText(/protocol|valid/);
});

test('garden_invite_host_moves: after the host comes back on a new connection, the same invitation still works', async ({ gardens }) => {
  const first = await host(gardens);
  const link = await invitation(first, 'Up to 2');
  await first.page.reload();
  await expect(status(first.page)).toHaveText('Hosting', { timeout: 30_000 });
  const ada = await join(gardens, link);
  await send(ada.page, 'Found the host again');
});

test('garden_invite_while_frozen: a join waits while the host is away and completes when it returns', async ({ gardens }) => {
  const first = await host(gardens);
  const link = await invitation(first, 'Up to 5');
  const ada = await join(gardens, link);
  await first.page.close();
  await expect(ada.page.getByText('The host is away. New messages wait until the host is back.')).toBeVisible({ timeout: 30_000 });
  const bo = await join(gardens, link, false);
  await expect(status(bo.page)).not.toHaveText('Connected', { timeout: 5_000 });
  expect(await node(bo.page, (view) => view.snapshot.membership)).not.toBe('Active');
  const back = await first.context.newPage();
  await back.goto('garden/');
  await expect(status(back)).toHaveText('Hosting', { timeout: 30_000 });
  await expect(status(bo.page)).toHaveText('Connected', { timeout: 60_000 });
  expect(await node(bo.page, (view) => view.snapshot.membership)).toBe('Active');
});

test('garden_storage_shrink: eight validators upload, seven drop out one by one, every object stays readable, and the host leaves nothing behind', async ({ gardens }) => {
  test.setTimeout(600_000);
  const first = await host(gardens, { maxValidators: 8 });
  const link = await invitation(first, /^Up to \d+$/);
  const members: Member[] = [first];
  for (let i = 1; i < 8; i++) members.push(await join(gardens, link));
  for (const [index, member] of members.entries()) await send(member.page, `Object ${index}`);
  const finalIds = () => node(first.page, (view) => view.snapshot.entries.filter((item) => item.stage === 'final').map((item) => item.contentId));
  await expect.poll(async () => (await finalIds()).length, { timeout: 30_000 }).toBe(8);
  const ids = await finalIds();
  const settled = async (alive: Member[]) => {
    for (const member of alive) await expect.poll(() => node(member.page, (view) => view.settled), { timeout: 90_000 }).toBe(true);
  };
  await settled(members);
  for (let gone = 1; gone < 8; gone++) {
    const leaving = members[gone];
    const key = await node(leaving.page, (view) => view.snapshot.me);
    await leaving.context.close();
    const alive = [first, ...members.slice(gone + 1)];
    await expect.poll(() => first.page.evaluate((target) => window.__gardenNode!.snapshot.validators.find((validator) => validator.key === target)?.status, key), { timeout: 60_000 }).toBe('Suspended');
    await settled(alive);
    for (const cid of ids) {
      const text = await first.page.evaluate((id) => window.__gardenNode!.objectText(id), cid);
      expect(text.startsWith('BUD-OBJECT 1')).toBe(true);
    }
  }
  await first.page.getByRole('button', { name: 'Status', exact: true }).click();
  await first.page.getByRole('button', { name: 'Leave Garden' }).last().click();
  await first.page.getByRole('dialog', { name: 'Leave this Garden?' }).getByRole('button', { name: 'Leave Garden' }).click();
  await expect(first.page.getByText(/Nothing of it remains on this device/)).toBeVisible({ timeout: 60_000 });
  expect(await storedRecords(first.page)).toBe(0);
});
