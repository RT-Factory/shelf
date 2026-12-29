import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { newUser, publish } from './helpers';

// The Snakes and ladders game (one HTML file) on its own, with no sign-in. Dice are fixed by stubbing Math.random.
const GAME = readFileSync(new URL('./fixtures/rooms/snakes-and-ladders.html', import.meta.url), 'utf8');

type SL = { geom: () => { heads: { h: number; xy: number[] }[]; bodies: number[][][]; ladders: number[][][] }; LADDERS: Record<number, number>; SN: { k: string; h?: number; t?: number; mv?: number; sl?: number; venom?: number }[]; MOVES: number[][]; render: () => void; S: { round: number; turn: number; players: { pos: number; miss: number }[]; log: string[] } };
const sl = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify({ ...(window as never as { SL: object }).SL })) as SL);
const open = async (page: Page, o: { special?: boolean; players?: number } = {}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setContent(GAME, { waitUntil: 'domcontentloaded' });
  await page.locator('#count').selectOption(String(o.players ?? 2));
  if (o.special === false) await page.getByLabel(/Special snakes/).uncheck();
  await page.getByRole('button', { name: 'Start game' }).click();
};
/** Rolls n (Math.random is stubbed) and waits for the move to finish. */
const roll = async (page: Page, n: number) => {
  await page.evaluate((n) => { Math.random = () => (n - 0.5) / 6; }, n);
  await page.locator('#die').click();
  await page.waitForFunction(() => !(window as never as { SL: { busy: boolean } }).SL.busy);
};
/** Puts the player whose turn it is on a square. */
const setPos = (page: Page, pos: number) => page.evaluate((pos) => { const S = (window as never as { SL: SL }).SL.S; S.players[S.turn].pos = pos; }, pos);
const venom = (page: Page) => page.locator('.sn text').filter({ hasText: /^VENOM$/ });
const heads = (page: Page) => page.locator('.sn').evaluateAll((a) => a.map((e) => +(e as HTMLElement).dataset.h!).sort((x, y) => x - y));

test('board data: 10 snakes, 6 ladders, no square used twice in any place of the moving snake', async ({ page }) => {
  await open(page);
  const { LADDERS, SN, MOVES } = await sl(page);
  expect(Object.keys(LADDERS)).toHaveLength(6);
  expect(SN).toHaveLength(10);
  expect(SN.filter((s) => s.mv)).toHaveLength(1);
  expect(SN.filter((s) => s.sl != null).map((s) => s.sl).sort()).toEqual([0, 1]);
  expect(SN.filter((s) => s.venom)).toHaveLength(1);
  expect(MOVES.length).toBeGreaterThanOrEqual(3);
  expect(MOVES.length).toBeLessThanOrEqual(4);
  for (const m of MOVES) {
    const fixed = SN.filter((s) => !s.mv).map((s) => [s.h!, s.t!]);
    const all = [...Object.entries(LADDERS).flat().map(Number), ...fixed.flat(), ...m];
    expect(new Set(all).size, `clash with moving place ${m}`).toBe(all.length);
    expect(all).not.toContain(1);
    expect(all.every((n) => n >= 2 && n <= 99)).toBe(true);
    expect(m[0]).toBeGreaterThan(m[1]);
    const hs = [...fixed.map((f) => f[0]), m[0]].sort((a, b) => a - b);
    let run = 1;
    for (let i = 1; i < hs.length; i++) { run = hs[i] === hs[i - 1] + 1 ? run + 1 : 1; expect(run).toBeLessThan(6); }
  }
  for (const [a, b] of Object.entries(LADDERS)) expect(b).toBeGreaterThan(+a);
  // Mix of long and short drops.
  const drops = SN.filter((s) => !s.mv).map((s) => s.h! - s.t!);
  expect(Math.max(...drops)).toBeGreaterThanOrEqual(40);
  expect(Math.min(...drops)).toBeLessThanOrEqual(25);
  await expect(page.locator('.sn')).toHaveCount(10);
  await expect(page.locator('#boardtxt')).toContainText('Snakes:');
});

test('a sleeping snake does not bite, and it looks asleep', async ({ page }) => {
  await open(page);
  await expect(page.locator('.sn.asleep')).toHaveCount(1);
  await expect(page.locator('.sn.asleep .zz')).toHaveText('Zzz');
  await setPos(page, 75);
  await roll(page, 3); // the python on 78 sleeps in round 1
  expect((await sl(page)).S.players[0].pos).toBe(78);
  await expect(page.locator('#log li').first()).toContainText('asleep');
});

test('the venomous snake makes you miss your next turn, even after a 6', async ({ page }) => {
  await open(page);
  await expect(venom(page)).toBeVisible();
  await setPos(page, 37);
  await roll(page, 6); // 37 + 6 = 43, the rattlesnake: bites, and the 6 does not give another go
  let s = (await sl(page)).S;
  expect(s.players[0]).toMatchObject({ pos: 19, miss: 1 });
  expect(s.turn).toBe(1);
  await expect(page.locator('#list li').first()).toContainText('Misses next turn');
  await expect(page.locator('#log')).toContainText('Venom!');
  await roll(page, 1); // player 2 plays, then player 1's turn is missed and player 2 is back
  s = (await sl(page)).S;
  expect(s.players[0].miss).toBe(0);
  expect(s.turn).toBe(1);
  expect(s.round).toBe(1);
  await expect(page.locator('#log')).toContainText('misses this turn (venom)');
});

test('everyone poisoned at once, and undo restores the round and the missed turns', async ({ page }) => {
  await open(page);
  await setPos(page, 37);
  await roll(page, 6); // player 1 is poisoned
  await setPos(page, 37);
  await roll(page, 6); // player 2 is poisoned: both miss one turn, the round counter still goes up
  let s = (await sl(page)).S;
  expect(s.players.map((p) => p.miss)).toEqual([0, 0]);
  expect(s.round).toBe(2);
  expect(s.turn).toBe(0);
  await expect(page.locator('#log')).toContainText('misses this turn (venom)');
  await page.getByRole('button', { name: 'Undo move' }).click();
  s = (await sl(page)).S;
  expect(s.players.map((p) => p.miss)).toEqual([1, 0]);
  expect(s).toMatchObject({ round: 0, turn: 1 });
  await page.getByRole('button', { name: 'Undo move' }).click();
  s = (await sl(page)).S;
  expect(s.players.map((p) => p.miss)).toEqual([0, 0]);
  expect(s).toMatchObject({ round: 0, turn: 0 });
});

test('the moving snake moves every 3 rounds, and the sleepers swap every 2', async ({ page }) => {
  await open(page);
  const { MOVES } = await sl(page);
  await expect(page.getByText('moves in 3 rounds')).toBeVisible();
  expect(await heads(page)).toContain(MOVES[0][0]);
  const asleep = () => page.locator('.sn.asleep').getAttribute('data-h');
  const first = await asleep();
  for (let k = 0; k < 4; k++) await roll(page, 1); // 2 rounds
  expect(await asleep()).not.toBe(first);
  await expect(page.locator('#log')).toContainText('swapped');
  expect(await heads(page)).toContain(MOVES[0][0]);
  for (let k = 0; k < 2; k++) await roll(page, 1); // round 3 done
  expect(await heads(page)).toContain(MOVES[1][0]);
  expect(await heads(page)).not.toContain(MOVES[0][0]);
  await expect(page.locator('#log')).toContainText('slithered');
  await expect(page.locator('.sn text').filter({ hasText: 'Moves in 3' })).toBeVisible();
});

test('a snake that moves or wakes under a token does nothing', async ({ page }) => {
  await open(page);
  const { MOVES } = await sl(page);
  await setPos(page, MOVES[1][0]);
  await page.evaluate(() => { const L = (window as never as { SL: SL }).SL; L.S.round = 3; L.render(); }); // the snake arrives on that square
  await expect(page.locator(`.sn[data-h="${MOVES[1][0]}"]`)).toHaveCount(1);
  const s = (await sl(page)).S;
  expect(s.players[0]).toMatchObject({ pos: MOVES[1][0], miss: 0 });
});

test('Special snakes off: 10 ordinary snakes, nothing sleeps, moves or poisons', async ({ page }) => {
  await open(page, { special: false });
  await expect(page.locator('#how')).toBeHidden();
  await expect(page.locator('#status')).toBeHidden();
  await expect(page.locator('.sn')).toHaveCount(10);
  await expect(page.locator('.sn.asleep')).toHaveCount(0);
  await expect(venom(page)).toHaveCount(0);
  const { MOVES } = await sl(page);
  for (let k = 0; k < 8; k++) await roll(page, 1);
  expect(await heads(page)).toContain(MOVES[0][0]);
  await setPos(page, 75);
  await roll(page, 3); // the python on 78 bites in classic play
  expect((await sl(page)).S.players[0].pos).toBe(21);
  await setPos(page, 37);
  await roll(page, 6); // 43 is an ordinary snake: down to 19, a 6 rolls again, no missed turn
  const s = (await sl(page)).S;
  expect(s.players[1]).toMatchObject({ pos: 19, miss: 0 });
  expect(s.turn).toBe(1);
});

test('with special snakes on, the rules text shows', async ({ page }) => {
  await open(page);
  await expect(page.getByText('How the snakes work')).toBeVisible();
});

test('old saved games without the new fields load, and bad saved games are cleaned', async ({ page }) => {
  await page.addInitScript(() => {
    (window as never as { claude: unknown }).claude = { hot: { data: { players: [{ name: 'Ann', color: '#e53935', pos: 3 }, { name: '<b>Bo</b>', color: 'x', pos: 'far' }], opts: { exact: true, six: true }, turn: 1, log: ['hi'], last: 2 } } };
  });
  await page.route('http://old.test/', (r) => r.fulfill({ contentType: 'text/html', body: GAME }));
  await page.goto('http://old.test/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#list li')).toHaveCount(2);
  await expect(page.locator('#how')).toBeHidden();
  await expect(page.locator('#list')).toContainText('<b>Bo</b>');
  const s = (await sl(page)).S;
  expect(s).toMatchObject({ round: 0, turn: 1 });
  expect(s.players[1]).toMatchObject({ pos: 0, miss: 0 });
});

test('clear at 390px wide: no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('.board').screenshot({ path: test.info().outputPath('board-390.png') });
});

test('in every place of the moving snake, no body or ladder covers a head', async ({ page }) => {
  await open(page);
  const dist = (p: number[], a: number[], b: number[]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const { MOVES } = await sl(page);
  for (let place = 0; place < MOVES.length; place++) {
    await page.evaluate((r) => { const L = (window as never as { SL: SL }).SL; L.S.round = r; L.render(); }, place * 3);
    const g = await page.evaluate(() => (window as never as { SL: SL }).SL.geom());
    g.heads.forEach((h, i) => {
      g.bodies.forEach((body, j) => {
        if (j === i) return;
        for (let k = 0; k < body.length - 1; k++) expect(dist(h.xy, body[k], body[k + 1]), `place ${place}: head ${h.h} under body ${j}`).toBeGreaterThan(45);
      });
      for (const l of g.ladders) expect(dist(h.xy, l[0], l[1]), `place ${place}: head ${h.h} on a ladder`).toBeGreaterThan(45);
    });
    await page.locator('.board').screenshot({ path: test.info().outputPath(`place-${place}.png`) });
  }
});

test('Play again and New players do nothing while a move is showing', async ({ page }) => {
  await page.setContent(GAME, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.evaluate(() => { Math.random = () => 0.5; });
  await page.locator('#die').click();
  await page.locator('#restart').click();
  await page.locator('#newg').click();
  await expect(page.locator('#play')).toBeVisible();
  await page.waitForFunction(() => !(window as never as { SL: { busy: boolean } }).SL.busy, null, { timeout: 15_000 });
  expect((await sl(page)).S.players[0].pos).toBeGreaterThan(0);
});

test('the status text is easy to read', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setContent(GAME, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Start game' }).click();
    const [fg, bg] = await page.locator('#status').evaluate((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor]; });
    const lum = (c: string) => { const v = c.match(/\d+/g)!.slice(0, 3).map((x) => { const u = +x / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

test('phone, on the artefact page: the board and the die are on screen together', async ({ browser }) => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');
  const page = await newUser(browser);
  await publish(page, { title: 'Snakes phone', kind: 'game', content: GAME });
  const url = page.url();
  for (const size of [{ width: 390, height: 664 }, { width: 360, height: 560 }]) { // what a phone browser leaves for the page
    await page.setViewportSize(size);
    await page.goto(url);
    const g = page.frameLocator('iframe.frame');
    await g.getByRole('button', { name: 'Start game' }).click(); // scrolls down to the button first
    await expect(g.locator('#die')).toBeVisible();
    const m = await g.locator('body').evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { top: r('#svg').top, board: r('#svg').width, die: r('#die').bottom, high: innerHeight, wide: document.documentElement.scrollWidth - innerWidth };
    });
    expect(m.top).toBeGreaterThanOrEqual(0);
    expect(m.board).toBeGreaterThanOrEqual(200);
    expect(m.die).toBeLessThanOrEqual(m.high);
    expect(m.wide).toBeLessThanOrEqual(0);
    await page.locator('iframe.frame').scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`phone-${size.width}.png`) });
    expect(m.high).toBeLessThan(size.height); // some of the page stays in view, to scroll past the frame
  }
});
