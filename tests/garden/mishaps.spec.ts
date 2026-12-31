/**
 * What goes wrong between the page and the app: it answers late, says no,
 * or is not there; somebody touches a thing twice, or closes a tab before
 * what was begun in it is over. Nothing written is lost by it, nothing is done
 * twice, and nothing waits for good.
 */
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { asked, between, control, key, later, open, pair, phone, said, seen, tab, withApp } from './page';

withApp();
const times = async (method: string) => (await asked()).filter((one) => one === method).length;

test('garden_the_way_in_is_found_although_the_app_refuses_at_first', async ({ page }) => {
  let refused = 0; await between(page, 'status', async ({ n, go, refuse }) => { if (n > 3) { await go(); return; } refused += 1; await refuse(n === 1 ? 'busy' : 'error', n === 1 ? 429 : 500); });
  await pair(page); expect(refused).toBe(3); await expect(key(page, 'Blender')).toBeVisible();
});

test('garden_a_voice_is_said_once_and_no_microphone_stays_on', async ({ page }) => {
  // The browser asks the user whether the page may hear them, and they take their time.
  await page.addInitScript(() => { const all = window as unknown as { allow: (() => void)[]; tracks: MediaStreamTrack[] }; all.allow = []; all.tracks = []; navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => { all.allow.push(() => { const room = new AudioContext(); const tone = room.createOscillator(); const out = room.createMediaStreamDestination(); tone.connect(out); tone.start(); all.tracks.push(...out.stream.getAudioTracks()); resolve(out.stream); }); }); });
  const allow = () => page.evaluate(async () => { const all = window as unknown as { allow: (() => void)[] }; for (const one of all.allow.splice(0)) one(); await new Promise((resolve) => setTimeout(resolve, 150)); }); const on = () => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((one) => one.readyState === 'live').length);
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); const voice = chat.getByRole('button', { name: 'Voice', exact: true });
  // Pressed twice, it listens once; and what was said goes once, however often it is sent.
  await voice.click(); await voice.click(); await allow(); await expect(chat.getByRole('timer')).toBeVisible(); expect(await on()).toBe(1); await page.waitForTimeout(700); await chat.getByRole('button', { name: 'Send', exact: true }).dblclick();
  await expect(chat.locator('.said.is-own .bubble.is-voice')).toHaveCount(1); await expect(chat.getByRole('timer')).toHaveCount(0); await expect.poll(on).toBe(0); expect(await times('chat.attach')).toBe(1);
  // The tab is closed before they said yes: nothing here would show that it listens.
  await voice.click(); await chat.getByRole('button', { name: /^Close/ }).click(); await expect(page.locator('.tab.is-chat')).toHaveCount(0); await allow(); expect(await on()).toBe(0);
});

test('garden_words_nobody_heard_are_there_to_be_said_again', async ({ page }) => {
  await pair(page); const { chain } = await phone(); await between(page, 'word', async ({ n, go, refuse }) => (n === 1 ? refuse() : go())); await open(page, `words=${chain}.3`); const words = tab(page, 'words'); const field = words.getByLabel('Write', { exact: true });
  await words.getByRole('button', { name: /^Milo/ }).click(); await words.locator('.acts').getByRole('button', { name: 'Answer' }).click(); await field.fill('Bring the gloves'); await words.getByRole('button', { name: 'Send' }).click();
  await expect(words.getByRole('alert')).toContainText('does not answer yet'); await expect(field).toHaveValue('Bring the gloves'); await expect(words.locator('.answers')).toContainText('Milo');
  await words.getByRole('button', { name: 'Send' }).click(); await expect(words.locator('.talk-list .said').last().locator('.quote')).toContainText('I am in.'); await expect(field).toHaveValue(''); await expect(words.getByRole('alert')).toHaveCount(0);
});

test('garden_what_did_not_go_stays_where_it_was_said', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); const where = `chat=${chain}.${id}`; const no = later(); let last = () => {}; const heard = new Promise<void>((resolve) => { last = resolve; });
  await between(page, 'chat.send', async ({ params, n, go, refuse }) => { if (params.text === 'The first' && n === 1) await refuse(); else if (params.text === 'The second' && n === 2) { last(); await no.when; await refuse('slow'); } else await go(); });
  const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); const send = async (text: string) => { await field.fill(text); await chat.getByRole('button', { name: 'Send', exact: true }).click(); }; const shut = async () => { await chat.getByRole('button', { name: /^Close/ }).click(); await expect(page.locator('.tab.is-chat')).toHaveCount(0); };
  // One is refused while one looks on, the other after the tab is gone. Whoever comes back finds both, and what was begun after them.
  await open(page, where); await send('The first'); const wrong = chat.locator('.said .is-warning'); await expect(wrong).toHaveText('The group does not answer yet. Give it a moment.'); await send('The second'); await heard; await field.fill('And the th'); await shut(); no.say(); await page.waitForTimeout(300);
  await open(page, where); await expect(chat.locator('.said.is-own').filter({ hasText: /^The (first|second)/ })).toHaveCount(2); await expect(wrong).toHaveCount(2); await expect(field).toHaveValue('And the th');
  // A touch on why it did not go sends it again, once.
  await wrong.first().click(); await expect(wrong).toHaveCount(1); await expect(said(chat, 'The first')).toHaveCount(1); await expect(said(chat, 'The first').getByRole('button')).toBeVisible();
  // And the other one is let go of: it comes back with no tab.
  await said(chat, 'The second').locator('.bubble').click(); await chat.locator('.acts').getByRole('button', { name: 'Let it go' }).click(); await expect(said(chat, 'The second')).toHaveCount(0); await shut(); await open(page, where); await expect(said(chat, 'The first')).toHaveCount(1); await expect(said(chat, 'The second')).toHaveCount(0); expect(await times('chat.send')).toBe(1);
});

test('garden_who_writes_on_while_a_chat_begins_writes_on_in_it', async ({ page }) => {
  await pair(page); const { chain, theo } = await phone(); const go_ = later(); await between(page, 'chat.send', async ({ n, go }) => { if (n === 1) await go_.when; await go(); }); await open(page, `chat=${chain}.@${theo}`);
  const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeVisible(); await field.pressSequentially('Hello'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await field.pressSequentially('Is the saw'); go_.say();
  // The first word goes, and the chat is there. Whoever types notices nothing of it.
  await expect.poll(() => page.evaluate(() => location.hash)).not.toMatch(/@|%40/); await expect(page.locator('.tab.is-chat')).toHaveCount(1); await expect(field).toHaveValue('Is the saw'); await expect(field).toBeFocused(); await page.keyboard.type(' still there'); await expect(field).toHaveValue('Is the saw still there');
  await page.keyboard.press('Enter'); if (await field.inputValue()) await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(chat.locator('.said.is-own')).toHaveCount(2); await expect(chat.locator('.said.is-own').last()).toContainText('Is the saw still there');
});

test('garden_nobody_sees_that_a_chat_gets_its_name', async ({ page }) => {
  // In every picture the browser paints there is one chat, it stands still, and what was said is in it.
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' }); await pair(page); const { chain, theo } = await phone(); await open(page, 'chats'); await page.waitForTimeout(700); await open(page, `chat=${chain}.@${theo}`); const chat = tab(page, 'chat'); const before = page.url();
  await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeVisible(); await page.waitForTimeout(900); await chat.getByLabel('Write', { exact: true }).fill('Hello'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(chat.getByText('No message yet')).toHaveCount(0);
  await page.evaluate(() => {
    const all: string[] = []; Object.assign(window, { pictures: all }); const look = () => { const some = [...document.querySelectorAll<HTMLElement>('.tab.is-chat')].filter((one) => one.getClientRects().length > 0 && one.dataset.slot !== 'off'); const [one] = some; const style = one && getComputedStyle(one); const says = some.length !== 1 ? `${some.length} chats` : Number(style.opacity) < 1 || style.transform !== 'none' ? `it moves ${style.opacity} ${style.transform}` : one.querySelectorAll('.said').length === 1 ? 'well' : `${one.querySelectorAll('.said').length} said`; if (all.at(-1) !== says) all.push(says); requestAnimationFrame(look); }; requestAnimationFrame(look);
  });
  await expect.poll(() => page.evaluate(() => location.hash)).not.toMatch(/@|%40/); await page.waitForTimeout(700); expect(await page.evaluate(() => (window as unknown as { pictures: string[] }).pictures)).toEqual(['well']); expect(page.url()).not.toBe(before);
  // And the way back leads to where one was before, not into the same chat once more.
  await page.goBack(); await expect(chat).toHaveCount(0); await page.waitForTimeout(400); await expect(chat).toHaveCount(0); await expect(tab(page, 'chats')).toBeVisible();
});

test('garden_a_post_is_shared_once_and_what_is_written_meanwhile_stays', async ({ page }) => {
  await pair(page); const come = later(); await between(page, 'post', async ({ go }) => { await come.when; await go(); }); await open(page, 'write'); const write = tab(page, 'write'); const field = write.getByLabel('Write something'); const share = write.getByRole('button', { name: 'Share', exact: true });
  // It is closed while it goes, and opened again: it is still on its way, and cannot be shared a second time.
  await field.fill('The bed is dug'); await share.click(); await write.getByRole('button', { name: /^Close/ }).click(); await expect(page.locator('.tab.is-write')).toHaveCount(0); await open(page, 'write'); await expect(field).toBeVisible(); await expect(share).toBeDisabled();
  await field.fill('And watered'); await expect(share).toBeDisabled(); come.say(); await expect(share).toBeEnabled(); await expect(field).toHaveValue('And watered'); expect(await times('post')).toBe(1);
});

test('garden_a_list_is_made_once', async ({ page }) => {
  await pair(page); const come = later(); await between(page, 'list.create', async ({ n, go, refuse }) => { if (n === 1) { await refuse(); return; } await come.when; await go(); }); await open(page, 'lists'); const lists = tab(page, 'lists'); await lists.getByRole('button', { name: 'New list' }).click();
  const field = lists.getByLabel('New list').last(); await field.fill('Seeds'); await field.press('Enter'); await expect(lists.getByRole('alert')).toContainText('does not answer yet'); await field.press('Enter'); await field.press('Enter'); await page.waitForTimeout(200); come.say();
  await expect(lists.locator('.row').filter({ hasText: 'Seeds' })).toHaveCount(1); await page.waitForTimeout(300); await expect(lists.locator('.row').filter({ hasText: 'Seeds' })).toHaveCount(1); expect(await times('list.create')).toBe(1);
});

test('garden_a_search_that_is_not_answered_does_not_say_that_there_is_nothing', async ({ page }) => {
  await pair(page); await between(page, 'search', async ({ refuse }) => refuse('slow')); await key(page, 'Search').click(); const search = tab(page, 'search'); await search.getByRole('textbox').fill('stones');
  await expect(search).toContainText('It took too long'); await expect(search).not.toContainText('Not found');
});

test('garden_a_group_one_could_not_leave_is_still_there', async ({ page }) => {
  await pair(page); const { chain, chat: id, milo } = await phone(); await between(page, 'garden.leave', async ({ n, go, refuse }) => (n === 1 ? refuse('alone') : go())); await between(page, 'chat.delete', async ({ n, go, refuse }) => (n === 1 ? refuse('storage') : go()));
  await open(page, `about=${chain}`); const about = tab(page, 'about'); const leave = async () => { await about.getByRole('button', { name: 'Leave the group' }).click(); await about.getByRole('button', { name: 'Press again' }).click(); }; await leave(); await expect(about.getByRole('alert')).toContainText('None of the others is here now');
  await about.getByRole('button', { name: 'Press again' }).click(); await expect(page.locator('.tab.is-about')).toHaveCount(0);
  // The same with a chat that is taken away.
  await control({ reset: true }); await page.goto('about:blank'); await pair(page); await open(page, `chat=${chain}.${id}/person=${chain}.${milo}`); const person = tab(page, 'person'); await person.getByRole('button', { name: 'Delete the chat' }).click(); await person.getByRole('button', { name: 'Press again' }).click(); await expect(person.getByRole('alert')).toContainText('storage'); expect(await page.evaluate(() => location.hash)).toContain('chat=');
  await person.getByRole('button', { name: 'Press again' }).click(); await expect.poll(() => page.evaluate(() => location.hash)).not.toContain('chat=');
});

test('garden_what_waits_to_be_confirmed_is_let_be_with_another_touch', async ({ page }) => {
  await pair(page); let asks = 0; await between(page, 'testnet.exit', async ({ refuse }) => { asks += 1; await refuse('auth_required', 403); }); await between(page, 'wallet.words', async ({ refuse }) => { asks += 1; await refuse('auth_required', 403); });
  // The flower of Budlum opens at once. To close it is confirmed in the app, and a second touch means: let it be.
  await open(page, 'me'); const me = tab(page, 'me'); const flower = me.getByRole('switch', { name: /Budlum/ }); if (await flower.getAttribute('aria-checked') !== 'true') { await flower.click(); await expect(flower).toHaveAttribute('aria-checked', 'true'); } await expect.poll(() => times('status')).toBeGreaterThan(0); const sets = await times('testnet.set');
  await flower.click(); await expect(me).toContainText('Confirm it in the app'); await flower.click(); await expect(me).not.toContainText('Confirm it in the app'); await expect(flower).toHaveAttribute('aria-checked', 'true'); const then = asks; await page.waitForTimeout(1600); expect(asks).toBe(then); expect(await times('testnet.set')).toBe(sets);
  // The eye over the backup words asks once, however often it is touched.
  await open(page, 'keys'); const keys = tab(page, 'keys'); const eye = keys.getByRole('button', { name: 'Show', exact: true }); asks = 0; await eye.click(); await expect(keys).toContainText('Confirm it in the app'); await eye.click(); await expect(keys).not.toContainText('Confirm it in the app'); await eye.click(); await expect(keys).toContainText('Confirm it in the app'); asks = 0; await page.waitForTimeout(3000); expect(asks).toBeLessThanOrEqual(3);
});

test('garden_a_call_that_ended_behind_other_tabs_keeps_nobody_out', async ({ page }) => {
  await pair(page); const { chain, chat: id, second } = await phone(); await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); await expect(tab(page, 'call').locator('.bar')).toContainText(/00:0[1-9]/);
  // Its tab waits behind so many that it is not kept, and there the other one hangs up.
  await page.evaluate(({ chain: a, second: b, id: c }) => { location.hash = `/d.call/s.wallet/q.search/b.mix/b.lists/u.me/u.settings/d.group=${a}/d.group=${b}/d.chats/d.chat=${a}.${c}`; }, { chain, second, id }); await expect(seen(page).first()).toBeVisible(); await control({ gives: 'up' }); await page.waitForTimeout(4200);
  // Whoever rings after that is heard.
  await control({ ring: 'voice' }); await expect(tab(page, 'call').getByRole('alert')).toContainText('Milo');
});

test('garden_an_answer_from_before_puts_no_look_on', async ({ page }) => {
  await pair(page); await open(page, 'settings'); const settings = tab(page, 'settings'); await settings.getByRole('button', { name: 'Colour ring' }).click(); const ring = settings.getByRole('slider', { name: 'Colour', exact: true }); await expect(ring).toBeVisible(); await ring.focus();
  // What the app is told takes its time, and meanwhile the ring is turned further.
  const [one, two] = [later(), later()]; const told: string[] = []; await between(page, 'settings.set', async ({ n, params, go }) => { told.push(String(params.theme)); if (n === 1) await one.when; if (n === 2) await two.when; await go(); });
  const hue = () => page.locator('html').evaluate((html) => Number(getComputedStyle(html).getPropertyValue('--hue'))); let is = await hue(); const turn = async (steps: number) => { for (let i = 0; i < steps; i++) { await page.keyboard.press('ArrowRight'); is = (is + 12) % 360; expect(await hue()).toBe(is); } };
  const status = async () => { const answer = page.waitForResponse((response) => response.url().endsWith('/v1/call') && (response.request().postDataJSON() as { method?: string }).method === 'status'); await control({ event: { type: 'status' } }); await (await answer).finished(); await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))); };
  await turn(5); await status(); expect(await hue()).toBe(is); one.say(); await expect.poll(() => told.length).toBeGreaterThan(1); await status(); expect(await hue()).toBe(is); await turn(5); await status(); expect(await hue()).toBe(is); two.say();
  // Of many steps the last is told, and it is what the app has at the end.
  await expect.poll(() => told.length).toBe(3); expect(told[2]).toContain(`-${is}`); await status(); await status(); expect(await hue()).toBe(is); expect(told).toHaveLength(3);
});

test('garden_a_sparkle_that_was_touched_again_keeps_the_last_touch', async ({ page }) => {
  await pair(page); const no = later(); let went = 0; await between(page, 'mark', async ({ n, go, refuse }) => { went += 1; if (n === 1) { await no.when; await refuse(); } else await go(); }); await key(page, 'Blender').click(); const spark = tab(page, 'mix').locator('.post').first().locator('.is-spark'); const label = async () => await spark.locator('.spark path').evaluateAll((all) => all.map((one) => getComputedStyle(one).opacity + getComputedStyle(one).fill + (one.getAttribute('class') ?? '')).join()) + await spark.getAttribute('aria-label');
  const start = await label(); await spark.click(); const one = await label(); await expect.poll(() => went).toBe(1); await spark.click(); const two = await label(); expect(new Set([start, one, two]).size).toBe(3); no.say(); await expect.poll(() => went).toBe(2); await page.waitForTimeout(200); expect(await label()).toBe(two);
});

test('garden_what_one_said_of_oneself_is_there_to_be_changed', async ({ page }) => {
  // The group is still on its way in when the tab opens, and the app cannot say yet who one is there. What it says later is in the fields, and what was written meanwhile stays.
  const come = later(); let there = false; await between(page, 'members', async ({ go }) => { await come.when; await go(); });
  await page.route('**/v1/call', async (route) => { if (there || (route.request().postDataJSON() as { method?: string }).method !== 'status') { await route.fallback(); return; } const response = await route.fetch(); const { result } = await response.json() as { result: { garden: object } }; await route.fulfill({ response, json: { result: { ...result, garden: null } } }); });
  await pair(page); await open(page, 'edit'); const edit = tab(page, 'edit'); const [name, about] = [edit.getByLabel('Your name'), edit.getByLabel('About you')]; await expect(name).toBeVisible(); await expect(name).toHaveValue(''); await name.fill('Rosa of the stones');
  there = true; come.say(); await control({ event: { type: 'status' } }); await expect(about).toHaveValue('Tomatoes, mostly'); await expect(name).toHaveValue('Rosa of the stones'); await edit.getByRole('button', { name: 'Save' }).click(); await expect(page.locator('.tab.is-edit')).toHaveCount(0); await open(page, 'me'); await expect(tab(page, 'me')).toContainText('Rosa of the stones'); await expect(tab(page, 'me')).toContainText('Tomatoes, mostly');
});

test('garden_the_next_posts_are_asked_for_before_the_end_is_seen', async ({ page }) => {
  await pair(page); await control({ older: 60 }); await key(page, 'Blender').click(); const mix = tab(page, 'mix'); await expect(mix.locator('.post').first()).toBeVisible(); const feeds = async () => mix.locator('.post').count(); const had = await feeds();
  // Whoever reads towards the end has more of it before they are there.
  const near = await mix.evaluate((place) => { const body = place.querySelector('.body') as HTMLElement; const end = place.querySelector('.end') as HTMLElement; const scroller = body.scrollHeight > body.clientHeight + 4 ? body : document.scrollingElement as HTMLElement; scroller.scrollTop += end.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientHeight - 320; return Math.round(end.getBoundingClientRect().top - scroller.getBoundingClientRect().bottom); }); expect(near).toBeGreaterThan(200); await expect.poll(feeds).toBeGreaterThan(had);
});

test('garden_what_the_app_has_is_said_although_somebody_far_away_still_gets_it', async ({ page }) => {
  // An app answers only after it has tried everybody, and that takes long where a phone is away or on a slow way. The message is there meanwhile.
  await pair(page); const { chain, chat: id } = await phone(); await control({ keeps: 'chat.send' }); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true });
  const send = async (text: string) => { await field.fill(text); await chat.getByRole('button', { name: 'Send', exact: true }).click(); };
  // More of them than a browser asks one address at a time: each goes, and none stands in the way of the next.
  for (let i = 1; i <= 9; i++) { await send(`Word ${i}`); await expect(chat.locator('.said.is-own').filter({ has: page.getByRole('button', { name: new RegExp(`Word ${i}$`) }) })).toHaveCount(1); } await expect(chat.locator('.said canvas.codes')).toHaveCount(0); await expect(chat.locator('.is-warning')).toHaveCount(0); expect(await times('chat.send')).toBe(9);
});

test('garden_an_answer_that_is_lost_does_not_lose_the_message_nor_double_it', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); const send = async (text: string) => { await field.fill(text); await chat.getByRole('button', { name: 'Send', exact: true }).click(); };
  await between(page, 'chat.send', async ({ n, params, go, quiet, cut, refuse }) => {
    // One is there although it is said that it did not go; the answer to another is cut off, as when a phone goes from one network to the next; and the last is cut off before the app has it.
    if (params.text === 'Said no') { await quiet(); await refuse('node'); } else if (params.text === 'Cut after') await cut(true); else if (params.text === 'Cut before' && n < 4) await cut(); else await go();
  });
  await open(page, `chat=${chain}.${id}`); for (const text of ['Said no', 'Cut after', 'Cut before']) { await send(text); await expect(said(chat, text)).toHaveCount(1); await expect(said(chat, text).getByRole('button', { name: new RegExp(`${text}$`) })).toBeVisible(); }
  await page.waitForTimeout(4000); await expect(chat.locator('.is-warning')).toHaveCount(0); await expect(chat.locator('.said.is-own').filter({ hasText: /^(?:Said no|Cut after|Cut before)$/ })).toHaveCount(3); expect(await times('chat.send')).toBe(3);
});

test('garden_what_was_said_while_the_app_was_gone_goes_when_it_is_back', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); await expect(chat.locator('.said').first()).toBeVisible(); await control({ mode: 'gone', cut: 'Are you there?' });
  await chat.getByLabel('Write', { exact: true }).fill('I am here'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(said(chat, 'I am here').locator('.is-warning')).toHaveText('The app cannot be reached.', { timeout: 15_000 });
  await control({ mode: 'ready' }); await expect(chat.locator('.is-warning')).toHaveCount(0, { timeout: 20_000 }); await expect(said(chat, 'I am here')).toHaveCount(1); await expect(said(chat, 'I am here').getByRole('button', { name: /I am here$/ })).toBeVisible(); expect(await times('chat.send')).toBe(1);
});

test('garden_a_first_word_waits_for_nobody_who_is_away', async ({ page }) => {
  // The chat is there before the other phone has answered: the app tells of it, and what was said goes into it, once for each.
  await pair(page); const { chain, theo } = await phone(); await between(page, 'chat.open', async ({ go }) => { void go(); await new Promise((done) => setTimeout(done, 400)); await control({ event: { type: 'chat', session: `0x${createHash('sha256').update(theo).digest('hex')}`, garden: chain } }); }); await control({ keeps: 'chat.open' }); await open(page, `chat=${chain}.@${theo}`);
  const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeVisible(); for (const text of ['Hello', 'It is me']) { await field.fill(text); await chat.getByRole('button', { name: 'Send', exact: true }).click(); }
  await expect.poll(() => page.evaluate(() => location.hash)).not.toMatch(/@|%40/); await expect(chat.locator('.said.is-own')).toHaveCount(2); await expect(chat.locator('.is-warning')).toHaveCount(0); expect(await times('chat.open')).toBe(1);
});

test('garden_it_is_said_who_a_message_waits_for_and_only_where_it_does', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); const send = async (place: ReturnType<typeof tab>, text: string) => { await place.getByLabel('Write', { exact: true }).fill(text); await place.getByRole('button', { name: 'Send', exact: true }).click(); await expect(said(place, text).getByRole('button', { name: new RegExp(`${text}$`) })).toBeVisible(); };
  // Somebody who is there gets it in a moment: nothing says that it waits, and after a while only that it is on its way.
  await control({ waits: true }); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); await send(chat, 'Quick'); await expect(chat.locator('.said-note')).toHaveCount(0); await expect(said(chat, 'Quick').locator('.said-note')).toHaveText('On its way');
  // Whoever is away gets it when they are on; and of a group only they do not have it yet.
  await control({ away: 'milo' }); await expect(said(chat, 'Quick').locator('.said-note')).toHaveText('Goes when Milo is on'); await open(page, `group=${chain}`); const group = tab(page, 'group'); await send(group, 'To all'); await expect(said(group, 'To all').locator('.said-note')).toHaveText('Goes to the others when they are on');
});

test('garden_what_lies_far_away_does_not_hold_up_what_is_said', async ({ page }) => {
  // Pictures that are still on other phones take their time. A browser asks one address six things at once: some room is left for what is written.
  await pair(page); const { chain } = await phone(); await control({ pictures: 9, keeps: 'pictures' }); let waits = 0; page.on('request', (request) => { if (request.url().includes('/v1/chat/')) waits += 1; }); await open(page, `group=${chain}`); const group = tab(page, 'group'); await expect.poll(() => waits).toBeGreaterThan(2); await page.waitForTimeout(500); expect(waits).toBeLessThan(5);
  await group.getByLabel('Write', { exact: true }).fill('Still here'); await group.getByRole('button', { name: 'Send', exact: true }).click(); const here = said(group, 'Still here').getByRole('button', { name: /Still here$/ }); await expect(here).toBeVisible();
  // Nor its codes, which are on this phone.
  await expect(group.locator('.flies')).toHaveCount(0); await here.click(); await group.locator('.acts').getByRole('button', { name: 'Show as QR codes' }).click(); await expect(group.locator('.codes-film.is-plays canvas')).toBeVisible();
});

test('garden_what_is_said_to_an_app_that_only_just_began_goes_into_the_chat_there_is', async ({ page }) => {
  // Up to 1.3.1 it answers before it has looked at its chats: it knows of none then, and whoever asks for one gets another. One after it looks first, which garden/tests/phones.py asks of the app itself.
  await control({ version: '1.3.1' }); const { chain, chat, milo } = await phone(); let looked = false; const early: string[] = [];
  await page.route('**/v1/call', async (route) => {
    const { method } = route.request().postDataJSON() as { method: string }; if (looked || !['chats', 'chat.open', 'chat.send'].includes(method)) { await route.fallback(); return; }
    if (method !== 'chats') early.push(method); const headers = { 'Access-Control-Allow-Origin': await route.request().headerValue('origin') ?? '*' };
    await (method === 'chats' ? route.fulfill({ headers, json: { result: { chats: [] } } }) : route.fulfill({ status: 422, headers, json: { error: { code: 'node', message: 'Connection refused' } } }));
  });
  await pair(page); setTimeout(() => { looked = true; }, 1200); await open(page, `chat=${chain}.@${milo}`);
  const it = tab(page, 'chat'); await it.getByLabel('Write', { exact: true }).fill('Early'); await it.getByRole('button', { name: 'Send', exact: true }).click(); await expect(said(it, 'Early')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toContain(chat); await expect(said(it, 'Early')).toHaveCount(1); await expect(it.locator('.is-warning')).toHaveCount(0); expect(await it.locator('.said').count()).toBeGreaterThan(1); expect(early).toEqual([]);
});

test('garden_what_did_not_go_is_not_taken_for_what_was_said_long_ago', async ({ page }) => {
  // The list of chats is not here yet: one that is there already looks as if it only began now.
  await pair(page); const { chain, theo } = await phone(); let refuses = false; await between(page, 'chat.send', async ({ go, refuse }) => { if (refuses) await refuse(); else await go(); });
  const chat = tab(page, 'chat'); const says = async () => { await chat.getByLabel('Write', { exact: true }).fill('Yes'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); };
  await open(page, `chat=${chain}.@${theo}`); await says(); await expect(chat.locator('.said.is-own')).toHaveCount(1); await expect.poll(() => page.evaluate(() => location.hash)).not.toMatch(/@|%40/);
  // A new page, which was told of no chat before.
  await page.goto('about:blank'); const come = later(); await between(page, 'chats', async ({ go }) => { await come.when; await go(); }); await pair(page); refuses = true; await open(page, `chat=${chain}.@${theo}`); await says(); expect(await page.evaluate(() => location.hash)).toMatch(/@|%40/);
  const again = chat.locator('.is-warning'); await expect(again).toBeVisible(); come.say(); refuses = false; await again.click(); await expect(again).toHaveCount(0); await expect(chat.locator('.said.is-own')).toHaveCount(2);
});
