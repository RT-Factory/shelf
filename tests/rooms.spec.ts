import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BASE, newAdmin, newUser, publish } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

// §5e live rooms. The sample game is the online Snakes and ladders.
const GAME = readFileSync(new URL('./fixtures/rooms/snakes-and-ladders.html', import.meta.url), 'utf8');

/** Opens a room socket from a Shelf page, the way the bridge does. Resolves on hello or close. */
const sock = (page: Page, id: string, name: string) =>
  page.evaluate(
    ([id, name]) =>
      new Promise<number>((res) => {
        const w = window as unknown as { socks: { ws: WebSocket; got: { t: string; [k: string]: unknown }[]; closed: { code: number; reason: string } | null }[] };
        w.socks ??= [];
        const s = { ws: new WebSocket(`ws://${location.host}/api/a/${id}/room/${name}`), got: [] as never[], closed: null as never };
        const i = w.socks.push(s) - 1;
        s.ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          s.got.push(m as never);
          if (m.t === 'hello') res(i);
          if (m.t === 'closed') s.closed = { code: 4002, reason: m.error } as never; // as the bridge reads it
        };
        s.ws.onclose = (e) => { s.closed = { code: e.code, reason: e.reason } as never; res(i); };
      }),
    [id, name],
  );
const state = (page: Page, i: number) =>
  page.evaluate((i) => { const s = (window as unknown as { socks: { got: unknown[]; closed: unknown }[] }).socks[i]; return { got: s.got as { t: string; error?: string; data?: string }[], closed: s.closed as { code: number; reason: string } | null }; }, i);
const sendRaw = (page: Page, i: number, text: string) =>
  page.evaluate(([i, text]) => (window as unknown as { socks: { ws: WebSocket }[] }).socks[+i].ws.send(text), [String(i), text]);

test('two people play Snakes and ladders online, and one comes back after a reload', async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await newUser(browser);
  const id = (await publish(host, { title: 'Snakes online', kind: 'game', content: GAME }))!;
  const friend = await newUser(browser);
  await friend.goto(`/a/${id}`);

  const h = host.frameLocator('iframe.frame');
  const f = friend.frameLocator('iframe.frame');
  for (const g of [h, f]) {
    await g.getByLabel('Room code').fill('test1');
    await g.getByRole('button', { name: 'Join room' }).click();
  }
  await expect(host.getByText('People in this room see what you send.')).toBeVisible();
  await expect(h.locator('#who li')).toHaveCount(2);
  await expect(f.locator('#lobmsg')).toHaveText(/Waiting for .* to start/);
  await h.getByRole('button', { name: 'Start game' }).click();

  await expect(f.locator('#list li')).toHaveCount(2);
  await expect(f.locator('#msg')).toHaveText(/’s turn/);
  await expect(f.getByRole('button', { name: /Roll the die/ })).toBeDisabled();
  await h.getByRole('button', { name: /Roll the die/ }).click();
  // The move shows on the other device (the token walks, so allow for the animation).
  await expect(f.locator('#log li').first()).toHaveText(/rolled \d/, { timeout: 5_000 });
  await expect(f.locator('#log li').first()).toHaveText(await h.locator('#log li').first().textContent() as string);

  // Someone who drops out and comes back gets their seat back.
  await friend.reload();
  await f.getByLabel('Room code').fill('test1');
  await f.getByRole('button', { name: 'Join room' }).click();
  await expect(f.locator('#list li')).toHaveCount(2);
  await expect(h.locator('#msg')).not.toHaveText(/left the room/);
  await expect(h.locator('#skip')).toBeHidden();
});

test('Snakes and ladders online: the host sets the options, and both devices show the same board', async ({ browser }) => {
  test.setTimeout(300_000);
  const host = await newUser(browser);
  const id = (await publish(host, { title: 'Snakes same', kind: 'game', content: GAME }))!;
  const friend = await newUser(browser);
  await friend.goto(`/a/${id}`);
  const h = host.frameLocator('iframe.frame');
  const f = friend.frameLocator('iframe.frame');
  for (const g of [h, f]) {
    await g.getByLabel('Room code').fill('same1');
    await g.getByRole('button', { name: 'Join room' }).click();
  }
  await expect(h.locator('#who li')).toHaveCount(2);
  // The options are in the lobby for the host only.
  await expect(h.getByLabel(/Special snakes/)).toBeVisible();
  await expect(f.getByLabel(/Special snakes/)).toBeHidden();
  await h.getByRole('button', { name: 'Start game' }).click();
  await expect(f.locator('#list li')).toHaveCount(2);
  await expect(f.locator('#status')).toContainText('Round 1');
  // The host's device is slow (each step of an animation takes longer), so the guest's roll arrives while the host is still showing the move before.
  await h.locator('body').evaluate(() => { (window as never as { SL: { lag: number } }).SL.lag = 300; });
  const idle = async () => {
    for (const g of [h, f]) await expect.poll(() => g.locator('body').evaluate(() => (window as never as { SL: { busy: boolean } }).SL.busy), { timeout: 90_000 }).toBe(false);
  };
  // The first roll is a 2, never a 6 (a 6 would keep the turn with the host). Later rolls are random.
  await h.locator('body').evaluate(() => {
    const real = Math.random;
    Math.random = () => 0.2;
    document.getElementById('die')!.addEventListener('click', () => { Math.random = real; }, { once: true });
  });
  // Six rolls, whoever's turn it is. A 6 rolls again, so just click what is enabled.
  for (let k = 0; k < 6; k++) {
    await expect(async () => {
      for (const g of [h, f]) {
        const die = g.getByRole('button', { name: /Roll the die/ });
        if (await die.isEnabled()) { await die.click(); return; }
      }
      throw new Error('no turn yet');
    }).toPass({ timeout: 60_000 });
    if (k > 0) continue; // the host's first move is still showing while the guest takes the next turn
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 40_000 });
  }
  await idle();
  await expect(async () => {
    const [a, b] = await Promise.all([h, f].map(async (g) => ({
      status: await g.locator('#status').textContent(),
      log: await g.locator('#log').textContent(),
      list: await g.locator('#list').textContent(),
      heads: await g.locator('.sn').evaluateAll((e) => e.map((x) => (x as HTMLElement).dataset.h + (x.classList.contains('asleep') ? 'z' : '')).join()),
    })));
    expect(b).toEqual(a);
  }).toPass({ timeout: 15_000 });
});

test('invite link: signed-out friends land in the room and play as Guest 1 and Guest 2', async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await newUser(browser);
  await host.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const id = (await publish(host, { title: 'Snakes invite', kind: 'game', content: GAME }))!;
  const h = host.frameLocator('iframe.frame');
  await h.getByLabel('Room code').fill('party');
  await h.getByRole('button', { name: 'Join room' }).click();
  await host.getByRole('button', { name: 'Copy invite link' }).click();
  await expect(host.getByRole('button', { name: 'Invite link copied' })).toBeVisible();
  const link = await host.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`${BASE}/a/${id}?room=sl-party`);

  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(link);
    return page.frameLocator('iframe.frame');
  };
  const g1 = await open();
  await expect(g1.locator('#who li')).toHaveText([/./, 'Guest 1 (you)']);
  const g2 = await open();
  await expect(g2.locator('#who li')).toHaveText([/./, 'Guest 1', 'Guest 2 (you)']);

  await h.getByRole('button', { name: 'Start game' }).click();
  // The host rolls until the turn passes (a 6 rolls again), then the guest rolls.
  const hostDie = h.getByRole('button', { name: /Roll the die/ });
  await expect(async () => {
    if (await hostDie.isEnabled()) await hostDie.click();
    await expect(g1.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 4_000 });
  }).toPass({ timeout: 40_000 });
  await g1.getByRole('button', { name: /Roll the die/ }).click();
  await expect(h.locator('#log li').first()).toHaveText(/^Guest 1 rolled \d/, { timeout: 5_000 });

  // A bad room name in the link is ignored.
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/a/${id}?room=no%20spaces`);
  await expect(page.frameLocator('iframe.frame').getByRole('button', { name: 'Join room' })).toBeVisible();
});

test('room limits: 8 people, 4 KB, 10 messages a second, names, Origin', async ({ browser }) => {
  const maker = await newUser(browser);
  const id = (await publish(maker, { title: 'Room limits', content: '<!doctype html><p>x</p>' }))!;
  await maker.goto(`/a/${id}`);
  const socks = [];
  for (let n = 0; n < 8; n++) socks.push(await sock(maker, id, 'full'));
  expect((await state(maker, socks[7])).closed).toBeNull();
  const ninth = await sock(maker, id, 'full');
  expect((await state(maker, ninth)).closed).toEqual({ code: 4001, reason: 'This room is full.' });

  const [a, b] = [await sock(maker, id, 'limits'), await sock(maker, id, 'limits')];
  await sendRaw(maker, a, JSON.stringify('x'.repeat(5 * 1024)));
  await expect.poll(async () => (await state(maker, a)).got.find((m) => m.t === 'error')?.error).toBe('One message can be up to 4 KB.');
  await maker.evaluate((a) => { for (let n = 0; n < 11; n++) (window as unknown as { socks: { ws: WebSocket }[] }).socks[a].ws.send(String(n)); }, a);
  await expect.poll(async () => (await state(maker, b)).got.filter((m) => m.t === 'msg').length).toBe(10);
  await expect.poll(async () => (await state(maker, a)).got.filter((m) => m.t === 'error').length).toBe(2);
  // Messages carry a per-room id and the display name, never an email or user id.
  const msg = (await state(maker, b)).got.find((m) => m.t === 'msg') as unknown as { from: { id: string; name: string } };
  expect(Object.keys(msg.from).sort()).toEqual(['id', 'name']);
  expect(msg.from.id).toMatch(/^[0-9a-f]{8}$/);

  const bad = await sock(maker, id, 'no spaces');
  expect((await state(maker, bad)).closed?.code).toBe(4000);
  const other = await maker.request.get(`${BASE}/api/a/${id}/room/x`, { headers: { Upgrade: 'websocket', Origin: 'https://evil.example' } });
  expect(other.status()).toBe(403);
});

test('private artefacts refuse others; deleting or hiding closes the room', async ({ browser }) => {
  test.setTimeout(90_000);
  const maker = await newUser(browser);
  const id = (await publish(maker, { title: 'Private room', content: '<!doctype html><p>x</p>', visibility: 'Only me' }))!;
  const other = await newUser(browser);
  await other.goto('/');
  const refused = await sock(other, id, 'r');
  expect((await state(other, refused)).closed).toEqual({ code: 4000, reason: 'This artefact is gone.' });

  await maker.goto(`/a/${id}`);
  const s = await sock(maker, id, 'r');
  await maker.getByRole('button', { name: 'Delete' }).click();
  // The page is about to go, so watch the room from a second tab.
  const tab = await maker.context().newPage();
  await tab.goto('/');
  const t = await sock(tab, id, 'r');
  await maker.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect.poll(async () => (await state(tab, t)).closed?.code).toBe(4002);
  void s;

  // Hide: an admin hides a reported artefact, and the room closes for everyone in it.
  const id2 = (await publish(maker, { title: `Hidden room ${Date.now()}`, content: '<!doctype html><p>x</p>' }))!;
  const watcher = await (await browser.newContext()).newPage();
  await watcher.goto(`/a/${id2}`);
  const w = await sock(watcher, id2, 'r');
  await other.goto(`/report?type=artefact&id=${id2}`);
  await other.getByLabel('Spam or ads').check();
  await other.getByRole('button', { name: 'Send report' }).click();
  const admin = await newAdmin(browser);
  await admin.goto('/admin/reports');
  await admin.getByRole('row').filter({ hasText: 'Hidden room' }).first().getByRole('button', { name: 'Hide' }).click();
  await expect.poll(async () => (await state(watcher, w)).closed?.code).toBe(4002);
  const again = await sock(watcher, id2, 'r');
  expect((await state(watcher, again)).closed?.reason).toBe('This artefact is gone.');
});

test('Publish preview: a room with only you in it', async ({ browser }) => {
  const maker = await newUser(browser);
  await maker.goto('/publish');
  await maker.getByLabel('Code', { exact: true }).fill(`<!doctype html><p id="out">…</p><script>
    shelf.room.join('p').then(async (r) => { await r.send({ hi: 1 }); out.textContent = r.people.length + ':' + r.you.name; })
      .catch((e) => out.textContent = 'error:' + e.message);</script>`);
  const preview = maker.frameLocator('iframe[data-artefact="preview"]');
  await expect(preview.locator('#out')).toHaveText('1:You');
});
