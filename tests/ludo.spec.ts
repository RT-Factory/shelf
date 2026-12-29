import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { BASE, newUser, publish } from './helpers';

const FILE = new URL('./fixtures/rooms/ludo.html', import.meta.url);
const GAME = readFileSync(FILE, 'utf8');

// ---- The rules: plain functions in the game file, tested without any drawing. ----
type Tok = [number, number, number, number];
type Rules = {
  TRACK: number[][];
  cell(seat: number, rel: number): number[];
  abs(seat: number, rel: number): number;
  newGame(list: { name: string; pid?: string }[]): G;
  moves(S: G): { t: number; from: number; to: number }[];
  canMove(S: G, t: number): boolean;
  rollStep(S: G, n: number): { three: boolean; pass: boolean } | null;
  moveStep(S: G, t: number): { caps: unknown[]; finished: boolean; extra: boolean; place: number; over: boolean } | null;
  skip(S: G): boolean;
  validState(x: unknown): G | null;
};
type G = { players: { name: string; seat: number; tok: Tok }[]; turn: number; phase: string; roll: number; sixes: number; places: number[]; log: string[] };
declare global { interface Window { LudoRules: Rules } }

const rules = async (page: Page) => {
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
};
/** Runs `body` in the page with `R` (the rules) and `mk(n, tokens)` (a game, a turn and tokens set up). */
const inPage = <T>(page: Page, body: string) =>
  page.evaluate(
    (src) => {
      const R = window.LudoRules;
      const mk = (n: number, toks: Record<number, Tok> = {}, turn = 0) => {
        const S = R.newGame(Array.from({ length: n }, (_, i) => ({ name: 'P' + i })));
        for (const k of Object.keys(toks)) S.players[+k].tok = toks[+k];
        S.turn = turn;
        return S;
      };
      return new Function('R', 'mk', `return (${src})`)(R, mk);
    },
    body,
  ) as Promise<T>;

test.describe('Ludo rules', () => {
  test('the move list keeps older lines when another device sends its last few', async ({ page }) => {
    await rules(page);
    const r = await inPage<string[][]>(page, `[
      R.joinLog(['a','b','c'], ['b','c']),          // same place
      R.joinLog(['a','b','c'], ['b','c','d']),      // we were one behind
      R.joinLog(['a','x','x'], ['x','x','y']),      // repeated lines
      R.joinLog(['a','b'], []),                     // a new game
      R.joinLog(['a','b'], ['y','z']),              // too far behind: nothing in common
      [String(R.joinLog(Array.from({length:40},(_,i)=>'l'+i), ['l39','new']).length)] ]`);
    expect(r).toEqual([['a', 'b', 'c'], ['a', 'b', 'c', 'd'], ['a', 'x', 'x', 'y'], [], ['y', 'z'], ['40']]);
  });

  test('the board: a 52-square track, colours in order, two players opposite', async ({ page }) => {
    await rules(page);
    const r = await inPage<{ len: number; unique: number; starts: number[][]; two: number[]; col: number[][] }>(page, `{
      len: R.TRACK.length, unique: new Set(R.TRACK.map(c => c.join())).size,
      starts: [0,1,2,3].map(s => R.cell(s, 0)),
      two: mk(2).players.map(p => p.seat),
      col: [0,1,2,3].map(s => R.cell(s, 55)) }`);
    expect(r.len).toBe(52);
    expect(r.unique).toBe(52);
    expect(r.starts).toEqual([[1, 6], [8, 1], [13, 8], [6, 13]]); // Red, Green, Yellow, Blue clockwise
    expect(r.two).toEqual([0, 2]);
    expect(r.col).toEqual([[5, 7], [7, 5], [9, 7], [7, 9]]);
  });

  test('a 6 is needed to leave the yard, and it gives another roll', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      const S = mk(2); const out = {};
      out.no3 = R.rollStep(S, 3); out.turnAfter3 = S.turn; out.log = S.log[0];
      const T = mk(2); R.rollStep(T, 6);
      out.distinct = R.moves(T).length;           // four tokens in the yard are one move
      const ev = R.moveStep(T, 2);
      out.tok = T.players[0].tok; out.same = T.turn; out.phase = T.phase;
      out.bad = R.moveStep(T, 0);                  // not allowed: the phase is roll again
      return out })()`);
    expect((r.no3 as { pass: boolean }).pass).toBe(true);
    expect(r.turnAfter3).toBe(1);
    expect(r.log).toBe('P0 rolled 3. No token can move.');
    expect(r.distinct).toBe(1);
    expect(r.tok).toEqual([-1, -1, 0, -1]);
    expect(r.same).toBe(0);
    expect(r.phase).toBe('roll');
    expect(r.bad).toBeNull();
  });

  test('a 6 with no legal move still keeps the turn, except the third 6; every roll, move and skip raises the step', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      const S = mk(2, { 0: [56,56,56,55] });
      const a = R.rollStep(S, 6); const out = { pass: a.pass, turn: S.turn, phase: S.phase, sixes: S.sixes, log: S.log[0] };
      R.rollStep(S, 6); out.second = [S.turn, S.sixes];
      const t = R.rollStep(S, 6); out.third = [t.three, S.turn, S.sixes];
      const T = mk(2, { 0: [56,56,56,55] }); R.rollStep(T, 3); out.five = [T.turn, T.step];
      const U = mk(2, { 0: [3,-1,-1,-1] }); R.rollStep(U, 2); R.moveStep(U, 0); const s2 = U.step; R.skip(U);
      out.steps = [s2, U.step, R.rollStep(U, 9), U.step];
      return out })()`);
    expect([r.pass, r.turn, r.phase, r.sixes]).toEqual([true, 0, 'roll', 1]);
    expect(r.log).toBe('P0 rolled 6. No token can move. Rolls again.');
    expect(r.second).toEqual([0, 2]);
    expect(r.third).toEqual([true, 1, 0]);
    expect(r.five).toEqual([1, 1]);
    expect(r.steps).toEqual([2, 3, null, 3]);
  });

  test('capture sends every opponent token on an unsafe square home, and gives another roll', async ({ page }) => {
    await rules(page);
    // Red rel 5 is track square 5. Green rel 44 and Blue rel 18 (52 - 39 + ... ) are also track square 5.
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      const S = mk(4, { 0: [2,-1,-1,-1], 1: [44,44,-1,-1], 3: [18,-1,-1,-1], 2: [-1,-1,-1,-1] });
      const same = [R.abs(0,5), R.abs(1,44), R.abs(3,18)];
      R.rollStep(S, 3); const ev = R.moveStep(S, 0);
      return { same, caps: ev.caps.length, g: S.players[1].tok, b: S.players[3].tok, red: S.players[0].tok, turn: S.turn, phase: S.phase, extra: ev.extra } })()`);
    expect(r.same).toEqual([5, 5, 5]);
    expect(r.caps).toBe(3);
    expect(r.g).toEqual([-1, -1, -1, -1]);
    expect(r.b).toEqual([-1, -1, -1, -1]);
    expect(r.red).toEqual([5, -1, -1, -1]);
    expect([r.turn, r.phase, r.extra]).toEqual([0, 'roll', true]);
  });

  test('safe squares: stars and start squares never capture; tokens can share and pass each other', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      // Star: track square 8. Green token is there (Green rel 47). Red lands on it.
      const A = mk(2, { 0: [5,-1,-1,-1], 1: [-1,-1,-1,-1] }); A.players[1].seat = 1; A.players[1].tok = [47,-1,-1,-1];
      R.rollStep(A, 3); const a = R.moveStep(A, 0);
      // Start square: Green start is track square 13. Green token sits on it. Red lands there.
      const B = mk(2, { 0: [10,-1,-1,-1] }); B.players[1].seat = 1; B.players[1].tok = [0,-1,-1,-1];
      R.rollStep(B, 3); const b = R.moveStep(B, 0);
      // Unsafe square next to a start square: capture works.
      const C = mk(2, { 0: [10,-1,-1,-1] }); C.players[1].seat = 1; C.players[1].tok = [-1,-1,-1,-1];
      // Passing: two Green tokens on square 7 do not block Red moving from 5 with a 4.
      const D = mk(2, { 0: [5,-1,-1,-1] }); D.players[1].seat = 1; D.players[1].tok = [46,46,-1,-1];
      R.rollStep(D, 4); const d = R.moveStep(D, 0);
      return { aCaps: a.caps.length, aGreen: A.players[1].tok[0], aExtra: a.extra, bCaps: b.caps.length, bGreen: B.players[1].tok[0],
        safe: [...window.LudoRules.TRACK].length, d: D.players[0].tok[0], dGreen: D.players[1].tok.slice(0,2), dCaps: d.caps.length, aTurn: A.turn } })()`);
    expect(r.aCaps).toBe(0);
    expect(r.aGreen).toBe(47);
    expect(r.aExtra).toBe(false);
    expect(r.aTurn).toBe(1);
    expect(r.bCaps).toBe(0);
    expect(r.bGreen).toBe(0);
    // Red rel 9 = track 9, Green rel 46 = track 59 % 52 = 7: Red passes square 7 (two Green tokens), lands on 9. No capture.
    expect(r.d).toBe(9);
    expect(r.dGreen).toEqual([46, 46]);
    expect(r.dCaps).toBe(0);
  });

  test('exact roll to finish; same-square tokens are one move; extra roll in the centre', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      const S = mk(2, { 0: [53,53,56,56] }); R.rollStep(S, 4);
      const none = S.phase;                                 // 53 + 4 = 57: too many
      const T = mk(2, { 0: [53,53,50,-1] }); R.rollStep(T, 3);
      const distinct = R.moves(T).map(m => m.from);         // 53 twice is one move
      const e1 = R.canMove(T, 0), e2 = R.canMove(T, 1), e3 = R.canMove(T, 3);
      const ev = R.moveStep(T, 0);
      return { none, turnNone: S.turn, distinct, e1, e2, e3, fin: ev.finished, extra: ev.extra, turn: T.turn, phase: T.phase, tok: T.players[0].tok } })()`);
    expect(r.none).toBe('roll');
    expect(r.turnNone).toBe(1); // no legal move: the turn passes
    expect(r.distinct).toEqual([53, 50]);
    expect([r.e1, r.e2, r.e3]).toEqual([true, true, false]);
    expect(r.fin).toBe(true);
    expect(r.extra).toBe(true);
    expect([r.turn, r.phase]).toEqual([0, 'roll']);
    expect(r.tok).toEqual([56, 53, 50, -1]);
  });

  test('three 6s in a row lose the turn (the third is not played); other rolls break the streak', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      const S = mk(2, { 0: [3,-1,-1,-1] });
      R.rollStep(S, 6); R.moveStep(S, 0);
      const s1 = S.sixes;
      R.rollStep(S, 6); R.moveStep(S, 0);
      const s2 = S.sixes;
      const tok = S.players[0].tok.slice();
      const ev = R.rollStep(S, 6);
      const out = { s1, s2, three: ev.three, turn: S.turn, phase: S.phase, sixes: S.sixes, tok, tokAfter: S.players[0].tok, log: S.log[S.log.length-1] };
      // 6, capture with a 2, then 6, then 6 is not a third in a row.
      const T = mk(2, { 0: [3,-1,-1,-1] }); T.players[1].seat = 1; T.players[1].tok = [44,-1,-1,-1]; // Green rel 44 = track 5
      R.rollStep(T, 6); R.moveStep(T, 0);       // 9
      T.players[0].tok = [3,-1,-1,-1]; T.players[1].tok = [44,-1,-1,-1];
      R.rollStep(T, 2); const c = R.moveStep(T, 0); // 5: capture, extra roll
      R.rollStep(T, 6); R.moveStep(T, 0);
      const second = R.rollStep(T, 6);
      out.streak = [c.caps.length, T.sixes, second.three];
      return out })()`);
    expect([r.s1, r.s2]).toEqual([1, 2]);
    expect(r.three).toBe(true);
    expect(r.turn).toBe(1);
    expect(r.phase).toBe('roll');
    expect(r.sixes).toBe(0);
    expect(r.tokAfter).toEqual(r.tok); // nothing moved
    expect(r.log).toBe('P0 rolled a third 6 in a row. Turn lost.');
    expect(r.streak).toEqual([1, 2, false]);
  });

  test('places: play goes on after a winner, finished players are skipped, the last one gets the last place', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      // Green (1) is already placed 1st. Red is about to finish. Yellow and Blue are still playing.
      const S = mk(4, { 0: [56,56,56,55], 1: [56,56,56,56], 2: [55,55,-1,-1], 3: [30,-1,-1,-1] }); S.places = [1];
      R.rollStep(S, 1); const a = R.moveStep(S, 3);
      const out = { aPlace: a.place, aOver: a.over, turn: S.turn, phase: S.phase, places: S.places.slice() };
      // Yellow finishes all four. Blue is the only one left, so Blue gets 4th and the game ends.
      S.players[2].tok = [55,56,56,56]; R.rollStep(S, 1); const b = R.moveStep(S, 0);
      out.bPlace = b.place; out.bOver = b.over; out.final = S.places.slice(); out.phaseEnd = S.phase;
      out.after = R.rollStep(S, 3);  // game over: nothing more is accepted
      // Three players, two placed: the last one is placed at once.
      const T = mk(3, { 0: [56,56,56,55], 1: [56,56,56,56] }); T.places = [1];
      R.rollStep(T, 1); const c = R.moveStep(T, 3);
      out.c = [c.over, T.places.slice()];
      return out })()`);
    expect(r.aPlace).toBe(2);
    expect(r.aOver).toBe(false);
    expect(r.turn).toBe(2); // Green is skipped, Red is placed, so Yellow plays
    expect(r.phase).toBe('roll');
    expect(r.places).toEqual([1, 0]);
    expect(r.bPlace).toBe(3);
    expect(r.bOver).toBe(true);
    expect(r.final).toEqual([1, 0, 2, 3]);
    expect(r.phaseEnd).toBe('over');
    expect(r.after).toBeNull();
    expect(r.c).toEqual([true, [1, 0, 2]]);
  });

  test('skip passes the turn, also between a roll and a move; bad saved or received states are refused', async ({ page }) => {
    await rules(page);
    const r = await inPage<Record<string, unknown>>(page, `(() => {
      const S = mk(2, { 0: [0,-1,-1,-1] }); R.rollStep(S, 2);
      const before = [S.phase, S.turn]; R.skip(S);
      const ok = R.validState(JSON.parse(JSON.stringify(mk(3))));
      const bad = [
        null, 5, {}, { ...mk(2), players: [] }, { ...mk(2), turn: 2 }, { ...mk(2), phase: 'fly' }, { ...mk(2), sixes: 3 },
        { ...mk(2), phase: 'move', roll: 0 }, { ...mk(2), phase: 'over' }, { ...mk(2), places: [0,0] },
        { ...mk(2), players: mk(2).players.map(p => ({ ...p, tok: [0,0,0,99] })) },
        { ...mk(2), players: mk(2).players.map(p => ({ ...p, seat: 1 })) },
        { ...mk(2), phase: 'move', roll: 3 },          // a move is due but none is possible
      ].map(x => R.validState(x));
      return { before, after: [S.phase, S.turn], ok: !!ok, bad } })()`);
    expect(r.before).toEqual(['move', 0]);
    expect(r.after).toEqual(['roll', 1]);
    expect(r.ok).toBe(true);
    expect(r.bad).toEqual(Array(13).fill(null));
  });
});

// ---- One device ----
test('one device: a 6 brings a token out, the pick, three 6s and undo', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
  await expect(page.getByRole('heading', { name: 'Play online' })).toBeHidden();
  await page.getByRole('button', { name: 'Start game' }).click();
  const die = page.getByRole('button', { name: /Roll the die/ });
  const rig = (n: number) => page.evaluate((n) => { Math.random = () => (n - 0.5) / 6; }, n);

  // No 6: no token can move, the turn passes.
  await rig(3);
  await die.click();
  await expect(page.locator('#msg')).toHaveText(/Red rolled 3\. No token can move\. Green, your turn/);
  await page.getByRole('button', { name: 'Undo move' }).click();
  await expect(page.locator('#msg')).toHaveText(/Red, your turn/);

  // 6: only one distinct move (all four tokens are in the yard), so it is played by itself.
  await rig(6);
  await die.click();
  await expect(page.getByRole('button', { name: 'Red token 1, square 1' })).toBeVisible({ timeout: 5_000 });
  await expect(die).toBeEnabled(); // and Red rolls again
  // Second 6: a real choice. Tokens can be picked on the board or from the list.
  await die.click();
  const t1 = page.getByRole('button', { name: 'Red token 1, square 1, can move to 7' });
  await expect(t1).toBeEnabled({ timeout: 5_000 });
  await expect(page.getByRole('button', { name: 'Red token 2, in the yard, can come out to square 1' })).toBeEnabled();
  await expect(page.locator('#picks button')).toHaveCount(2);
  await expect(die).toBeDisabled();
  await t1.click();
  await expect(page.getByRole('button', { name: 'Red token 1, square 7' })).toBeVisible({ timeout: 5_000 });
  await expect(die).toBeEnabled({ timeout: 5_000 });
  // Third 6 in a row: the turn is lost.
  await die.click();
  await expect(page.locator('#msg')).toHaveText(/third 6 in a row\. Turn lost\. Green, your turn/, { timeout: 5_000 });
  // Undo puts back the turn, the token and the streak of two 6s.
  await expect(die).toBeEnabled({ timeout: 5_000 });
  await page.getByRole('button', { name: 'Undo move' }).click();
  await expect(page.locator('#msg')).toHaveText(/Red, your turn/);
  await expect(page.getByRole('button', { name: 'Red token 1, square 7' })).toBeVisible();
  await die.click();
  await expect(page.locator('#msg')).toHaveText(/third 6 in a row/, { timeout: 5_000 });
});

test('one device: two players sit in opposite corners, and a saved game comes back', async ({ page }) => {
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
  await page.getByLabel('Players').selectOption('2');
  await expect(page.getByLabel('Red player name')).toBeVisible();
  await expect(page.getByLabel('Yellow player name')).toBeVisible();
  await expect(page.getByLabel('Green player name')).toHaveCount(0);
  await page.getByLabel('Red player name').fill('Asha');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('#list li')).toHaveCount(2);
  await expect(page.locator('#list li').first()).toContainText('Asha');
  await expect(page.locator('.tk')).toHaveCount(8);
  // Start-up from saved state: the host page gives the game back through claude.hot.
  const saved = JSON.stringify({ players: [{ name: 'Zed', seat: 0, tok: [5, -1, 56, 56] }, { name: 'Mia', seat: 2, tok: [-1, -1, -1, 30] }], turn: 1, phase: 'roll', roll: 0, sixes: 0, places: [], log: ['hi'], last: 4 });
  const p2 = await page.context().newPage();
  await p2.addInitScript((d) => { (window as never as { claude: unknown }).claude = { hot: { data: JSON.parse(d) } }; }, saved);
  await p2.route('**/fonts.*/**', (r) => r.abort());
  await p2.goto(FILE.href);
  await expect(p2.locator('#list li').nth(1)).toContainText('Mia');
  await expect(p2.getByRole('button', { name: 'Red token 1, square 6' })).toBeVisible();
  await expect(p2.locator('#msg')).toHaveText('Mia, your turn. Tap the die.');
  // Nonsense saved data is ignored: the setup form shows.
  const p3 = await page.context().newPage();
  await p3.addInitScript(() => { (window as never as { claude: unknown }).claude = { hot: { data: { players: [{ name: 'x', seat: 9, tok: [] }] } } }; });
  await p3.route('**/fonts.*/**', (r) => r.abort());
  await p3.goto(FILE.href);
  await expect(p3.getByRole('heading', { name: 'New game' })).toBeVisible();
});

// ---- Online (needs the dev sign-in) ----
const online = test;
test.describe('Ludo online', () => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

  const frameOf = async (page: Page) => (await page.locator('iframe.frame').elementHandle())!.contentFrame();
  const rig = async (page: Page, n: number) => (await frameOf(page))!.evaluate((n) => { Math.random = () => (n - 0.5) / 6; }, n);
  const join = async (page: Page, code: string) => {
    const g = page.frameLocator('iframe.frame');
    await g.getByLabel('Room code').fill(code);
    await g.getByRole('button', { name: 'Join room' }).click();
    return g;
  };

  test('two devices stay in step, and the host comes back between a roll and a move', async ({ browser }) => {
    test.setTimeout(120_000);
    const host = await newUser(browser);
    const id = (await publish(host, { title: 'Ludo online', kind: 'game', content: GAME }))!;
    const friend = await newUser(browser);
    await friend.goto(`/a/${id}`);
    const h = await join(host, 'ludo1');
    const f = await join(friend, 'ludo1');
    await expect(h.locator('#who li')).toHaveCount(2);
    await expect(f.locator('#lobmsg')).toHaveText(/Waiting for .* to start/);
    await h.getByRole('button', { name: 'Start game' }).click();
    await expect(f.locator('#list li')).toHaveCount(2);
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeDisabled();

    // Host rolls 6: the token comes out on both devices; the host rolls again and moves 2.
    await rig(host, 6);
    await h.getByRole('button', { name: /Roll the die/ }).click();
    await expect(f.getByRole('button', { name: 'Red token 1, square 1' })).toBeVisible({ timeout: 8_000 });
    await expect(h.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 8_000 });
    await rig(host, 2);
    await h.getByRole('button', { name: /Roll the die/ }).click();
    await expect(f.getByRole('button', { name: 'Red token 1, square 3' })).toBeVisible({ timeout: 8_000 });
    await expect(h.getByRole('button', { name: 'Red token 1, square 3' })).toBeVisible();
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 8_000 });

    // Friend (Yellow: two players sit in opposite corners) rolls two 6s: the second is a real choice. Now the host reloads and comes back.
    await rig(friend, 6);
    await f.getByRole('button', { name: /Roll the die/ }).click();
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 8_000 });
    await f.getByRole('button', { name: /Roll the die/ }).click();
    await expect(f.locator('#picks button')).toHaveCount(2, { timeout: 8_000 });
    await expect(h.locator('#msg')).toHaveText(/is picking a token/);
    await host.reload();
    await join(host, 'ludo1');
    await expect(h.locator('#list li')).toHaveCount(2, { timeout: 8_000 });
    await expect(h.locator('#msg')).toHaveText(/is picking a token/);
    await expect(h.getByRole('button', { name: 'Red token 1, square 3' })).toBeVisible();
    await expect(f.locator('#skip')).toBeHidden();
    await expect(f.locator('#picks button')).toHaveCount(2); // the friend is now host and still has the pick
    await f.locator('#picks button').first().click();
    await expect(h.getByRole('button', { name: 'Yellow token 1, square 7' })).toBeVisible({ timeout: 8_000 });
    await expect(f.getByRole('button', { name: 'Yellow token 1, square 7' })).toBeVisible();
    await expect(h.locator('#log li').first()).toHaveText(await f.locator('#log li').first().textContent() as string);
  });

  test('the host can skip a player who left', async ({ browser }) => {
    test.setTimeout(120_000);
    const host = await newUser(browser);
    const id = (await publish(host, { title: 'Ludo skip', kind: 'game', content: GAME }))!;
    const friend = await newUser(browser);
    await friend.goto(`/a/${id}`);
    const h = await join(host, 'skip1');
    const f = await join(friend, 'skip1');
    await expect(h.locator('#who li')).toHaveCount(2);
    await h.getByRole('button', { name: 'Start game' }).click();
    await expect(f.locator('#list li')).toHaveCount(2);
    await rig(host, 3);
    await h.getByRole('button', { name: /Roll the die/ }).click(); // no 6: the turn passes to the friend
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 8_000 });
    await friend.close();
    await expect(h.locator('#msg')).toHaveText(/left the room/, { timeout: 8_000 });
    await h.getByRole('button', { name: 'Skip their turn' }).click();
    await expect(h.getByRole('button', { name: /Roll the die/ })).toBeEnabled();
    await expect(h.locator('#skip')).toBeHidden();
  });

  test('a guest from an invite link joins, and the game starts for them', async ({ browser }) => {
    test.setTimeout(90_000);
    const host = await newUser(browser);
    const id = (await publish(host, { title: 'Ludo invite', kind: 'game', content: GAME }))!;
    const h = await join(host, 'party');
    await expect(h.locator('#who li')).toHaveCount(1);
    const link = `${BASE}/a/${id}?room=lu-party`;
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(link);
    const g = guest.frameLocator('iframe.frame');
    await expect(g.locator('#who li')).toHaveText([/./, 'Guest 1 (you)']);
    await h.getByRole('button', { name: 'Start game' }).click();
    await expect(g.locator('#list li')).toHaveCount(2);
    await expect(g.locator('#list li').nth(1)).toContainText('Guest 1 (you)');
    await rig(host, 6);
    await h.getByRole('button', { name: /Roll the die/ }).click();
    await expect(g.locator('#log li').first()).toHaveText(/rolled 6: token 1 leaves the yard/, { timeout: 8_000 });
  });

  // A room member who is not the host (or not the player on turn) sends bad messages. Nothing changes.
  const sock = (page: Page, id: string, name: string) =>
    page.evaluate(([id, name]) => new Promise<number>((res) => {
      const w = window as unknown as { socks: { ws: WebSocket; got: { t: string; [k: string]: unknown }[] }[] };
      w.socks ??= [];
      const s = { ws: new WebSocket(`ws://${location.host}/api/a/${id}/room/${name}`), got: [] as never[] };
      const i = w.socks.push(s) - 1;
      s.ws.onmessage = (e) => { const m = JSON.parse(e.data); s.got.push(m as never); if (m.t === 'hello') res(i); };
      s.ws.onclose = () => res(i);
    }), [id, name]);
  const got = (page: Page, i: number) => page.evaluate((i) => (window as unknown as { socks: { got: { t: string; you?: { id: string; name: string }; list?: { id: string; name: string }[] }[] }[] }).socks[i].got, i);
  const say = (page: Page, i: number, m: unknown) => page.evaluate(([i, text]) => (window as unknown as { socks: { ws: WebSocket }[] }).socks[+i].ws.send(text as string), [String(i), JSON.stringify(m)]);

  test('illegal messages are ignored', async ({ browser }) => {
    test.setTimeout(120_000);
    const maker = await newUser(browser);
    const id = (await publish(maker, { title: 'Ludo bad messages', kind: 'game', content: GAME }))!;
    await maker.goto(`/a/${id}`);
    // X joins first, so X is the host. F is a normal player in the page.
    const x = await sock(maker, id, 'lu-bad');
    const friend = await newUser(browser);
    await friend.goto(`/a/${id}`);
    const f = await join(friend, 'bad');
    await expect(f.locator('#who li')).toHaveCount(2);
    const xid = (await got(maker, x)).find((m) => m.t === 'hello')!.you!;
    const fr = (await got(maker, x)).filter((m) => m.t === 'people').at(-1)!.list!.find((p) => p.id !== xid.id)!;
    const game = (over: object = {}) => ({
      type: 'state',
      S: { players: [{ name: xid.name, seat: 0, pid: xid.id, tok: [-1, -1, -1, -1] }, { name: fr.name, seat: 2, pid: fr.id, tok: [-1, -1, -1, -1] }],
        turn: 0, phase: 'roll', roll: 0, sixes: 0, step: 0, places: [], log: [], last: 1, ...over },
    });
    await say(maker, x, game());
    await expect(f.locator('#list li')).toHaveCount(2);
    await expect(f.locator('#msg')).toHaveText(/’s turn\.$/);
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeDisabled();

    // The player on turn sends bad rolls and a move in the wrong phase: all ignored.
    for (const m of [{ type: 'roll', n: 7, s: 0 }, { type: 'roll', n: 0, s: 0 }, { type: 'roll', n: 2.5, s: 0 }, { type: 'roll', n: '3', s: 0 }, { type: 'move', t: 0, s: 0 }, { type: 'move', t: 9, s: 0 }, { type: 'roll', n: 3 }, { type: 'roll' }, 'junk', { type: 'dance' }])
      await say(maker, x, m);
    // A bad state from the host (a token on square 99) is refused too.
    await say(maker, x, game({ players: [{ name: 'a', seat: 0, pid: xid.id, tok: [99, 0, 0, 0] }, { name: 'b', seat: 2, pid: fr.id, tok: [-1, -1, -1, -1] }] }));
    await maker.waitForTimeout(1500);
    await expect(f.locator('#log li')).toHaveCount(0);
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeDisabled();
    await expect(f.getByRole('button', { name: /token 1, in the yard/ }).first()).toBeVisible();

    // A third person who is not the host tries to hand out a game where it is F's turn. Refused.
    const y = await sock(maker, id, 'lu-bad');
    await say(maker, y, game({ turn: 1 }));
    await maker.waitForTimeout(1000);
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeDisabled();

    // A good roll goes through. 3 with all tokens in the yard: no move, so the turn passes to F.
    await say(maker, x, { type: 'roll', n: 3, s: 0 });
    await expect(f.locator('#log li').first()).toHaveText(`${xid.name} rolled 3. No token can move.`, { timeout: 8_000 });
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 8_000 });
    // Now it is F's turn: another roll from X is ignored.
    await say(maker, x, { type: 'roll', n: 4, s: 1 });
    await maker.waitForTimeout(1500);
    await expect(f.locator('#log li')).toHaveCount(1);
  });
});

// ---- More one-device checks ----
const saved = (page: Page, d: object) => page.addInitScript((x) => { (window as never as { claude: unknown }).claude = { hot: { data: x } }; }, d);
const game = (players: object[], over: object = {}) => ({ players, turn: 0, phase: 'roll', roll: 0, sixes: 0, step: 0, places: [], log: [], last: 1, ...over });
const rigged = (page: Page, n: number) => page.evaluate((n) => { Math.random = () => (n - 0.5) / 6; }, n);

test('a capture: the token goes home, the capturer rolls again, and it can be watched', async ({ page }) => {
  await saved(page, game([{ name: 'Asha', seat: 0, tok: [3, -1, -1, -1] }, { name: 'Ben', seat: 1, tok: [44, -1, -1, -1] }]));
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
  await rigged(page, 2);
  await page.getByRole('button', { name: /Roll the die/ }).click();
  await expect(page.locator('.burst')).toHaveCount(1, { timeout: 3_000 });
  await expect(page.getByRole('button', { name: 'Green token 1, in the yard' })).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('#msg')).toHaveText(/Captured 1 Ben token, sent home\. Rolls again\. Asha, your turn/);
  await expect(page.getByRole('button', { name: /Roll the die/ })).toBeEnabled();
});

test('phone: stacked tokens are one token with a count, 24px to pick; the die is under the board', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await saved(page, game([{ name: 'Asha', seat: 0, tok: [8, 8, 8, -1] }, { name: 'Ben', seat: 1, tok: [47, 47, -1, -1] }, { name: 'Cy', seat: 2, tok: [56, 56, 56, -1] }], { turn: 0, phase: 'move', roll: 3 }));
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
  const stack = page.getByRole('button', { name: 'Red tokens 1, 2 and 3, square 9, can move to 12' });
  await expect(stack).toBeVisible();
  expect((await stack.boundingBox())!.width).toBeGreaterThanOrEqual(24);
  await expect(stack.locator('.n')).toHaveText('3');
  await expect(page.getByRole('button', { name: 'Green tokens 1 and 2, square 48' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yellow tokens 1, 2 and 3, in the centre' })).toBeVisible();
  // Tokens on one square are one move, so a single hint ring and no choice list.
  await expect(page.locator('#picks')).toBeHidden();
  // Board, die and message are all on screen at 390 x 844 without scrolling.
  const die = (await page.locator('#die').boundingBox())!, msg = (await page.locator('#msg').boundingBox())!;
  expect(die.y + die.height).toBeLessThan(844);
  expect(msg.y + msg.height).toBeLessThan(844);
  await stack.click();
  await expect(page.getByRole('button', { name: 'Red tokens 2 and 3, square 9' })).toBeVisible({ timeout: 4_000 });
});

test('phone: starting a game shows the board and the die, not the end of the page', async ({ page }) => {
  await page.route('**/fonts.*/**', (r) => r.abort());
  for (const size of [{ width: 310, height: 498 }, { width: 280, height: 420 }]) { // the artefact frame on 390x664 and 360x560 phones
    await page.setViewportSize(size);
    await page.goto(FILE.href);
    await page.getByRole('button', { name: 'Start game' }).click(); // scrolls down to the button first
    const die = page.locator('#die');
    await expect(die).toBeVisible();
    const m = await die.evaluate((d) => ({ top: document.querySelector('#svg')!.getBoundingClientRect().top, die: d.getBoundingClientRect().bottom, high: innerHeight }));
    expect(m.top).toBeGreaterThanOrEqual(0);
    expect(m.die).toBeLessThanOrEqual(m.high);
  }
});

test('phone: four colours on one square do not hide each other', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await saved(page, game([{ name: 'Asha', seat: 0, tok: [8, 8, 8, -1] }, { name: 'Ben', seat: 1, tok: [47, 47, -1, -1] }, { name: 'Cy', seat: 2, tok: [34, -1, -1, -1] }, { name: 'Di', seat: 3, tok: [21, 21, -1, -1] }], { turn: 0, phase: 'move', roll: 3 }));
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
  const mids = [];
  for (const n of [/^Red tokens 1, 2 and 3/, /^Green tokens 1 and 2/, /^Yellow token 1,/, /^Blue tokens 1 and 2/]) {
    const b = (await page.getByRole('button', { name: n }).boundingBox())!;
    mids.push([b.x + b.width / 2, b.y + b.height / 2]);
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) expect(Math.hypot(mids[i][0] - mids[j][0], mids[i][1] - mids[j][1])).toBeGreaterThan(20);
  await page.screenshot({ path: 'test-results/ludo-four.png' });
});

test('keyboard: focus follows the die and the picks, and is never taken from elsewhere', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('**/fonts.*/**', (r) => r.abort());
  await page.goto(FILE.href);
  await page.getByRole('button', { name: 'Start game' }).click();
  await rigged(page, 6);
  const die = page.locator('#die');
  await die.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Red token 1, square 1' })).toBeVisible({ timeout: 6_000 });
  await expect(die).toBeFocused();            // it is still this player's turn to roll
  await page.keyboard.press('Enter');
  await expect(page.locator('#picks button')).toHaveCount(2, { timeout: 6_000 });
  await expect(page.locator('#picks button').first()).toBeFocused();
  await page.keyboard.press('Enter');         // pick: token 1 moves, a 6 gives another roll
  await expect(page.getByRole('button', { name: 'Red token 1, square 7' })).toBeVisible({ timeout: 6_000 });
  await expect(die).toBeFocused();
  // Someone typing elsewhere keeps focus.
  await page.getByRole('button', { name: 'Undo move' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Undo move' })).toBeFocused();
});

// ---- Accessibility (axe, WCAG 2.2 AA) on setup, lobby and play, light and dark ----
test('axe: setup, lobby and play in light and dark', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const people = [{ id: 'a1', name: 'Asha' }, { id: 'b2', name: 'Ben' }];
    (window as never as { shelf: unknown }).shelf = { room: { invited: () => Promise.resolve(null), join: async (n: string) => ({ name: n, link: 'x', people, you: people[0], on() {}, send: async () => {}, leave: async () => {} }) } };
  });
  await page.route('**/fonts.*/**', (r) => r.abort());
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(FILE.href);
    const axe = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((v) => `${scheme} ${where}: ${v.id} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`)).toEqual([]);
    };
    await axe('setup');
    await page.getByRole('button', { name: 'Join room' }).click();
    await expect(page.locator('#lobby')).toBeVisible();
    await axe('lobby');
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('#list li')).toHaveCount(2);
    await axe('play');
  }
});

// ---- Online: a slow device, and a dropped message ----
test.describe('Ludo online: drift', () => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');
  const frameOf = async (page: Page) => (await page.locator('iframe.frame').elementHandle())!.contentFrame();
  const rig = async (page: Page, n: number) => (await frameOf(page))!.evaluate((n) => { Math.random = () => (n - 0.5) / 6; }, n);
  const join = async (page: Page, code: string) => {
    const g = page.frameLocator('iframe.frame');
    await g.getByLabel('Room code').fill(code);
    await g.getByRole('button', { name: 'Join room' }).click();
    return g;
  };

  test('a slow device gets rolls and moves during its animation, and both end up equal', async ({ browser }) => {
    test.setTimeout(150_000);
    const host = await newUser(browser);
    const id = (await publish(host, { title: 'Ludo slow', kind: 'game', content: GAME }))!;
    const friend = await newUser(browser);
    await friend.goto(`/a/${id}`);
    const h = await join(host, 'slow1');
    const f = await join(friend, 'slow1');
    await expect(h.locator('#who li')).toHaveCount(2);
    await h.getByRole('button', { name: 'Start game' }).click();
    await expect(f.locator('#list li')).toHaveCount(2);
    // The friend's animations run four times slower.
    await (await frameOf(friend))!.evaluate(() => { const o = window.setTimeout; window.setTimeout = ((fn: TimerHandler, ms?: number, ...a: unknown[]) => o(fn, (ms || 0) * 4, ...a)) as typeof setTimeout; });
    const hd = h.getByRole('button', { name: /Roll the die/ });
    await rig(host, 6);
    await hd.click();                                   // 6: out of the yard, roll again
    await expect(hd).toBeEnabled({ timeout: 8_000 });
    await hd.click();                                   // another 6: a choice, so the host picks
    await expect(h.locator('#picks button')).toHaveCount(2, { timeout: 8_000 });
    await h.locator('#picks button').first().click();   // token 1 to square 7
    await expect(hd).toBeEnabled({ timeout: 8_000 });
    await rig(host, 3);
    await hd.click();                                   // 3: token 1 to square 10, turn passes
    await expect(h.getByRole('button', { name: 'Red token 1, square 10' })).toBeVisible({ timeout: 8_000 });
    // The friend is still working through them. It catches up, in order.
    await expect(f.getByRole('button', { name: 'Red token 1, square 10' })).toBeVisible({ timeout: 40_000 });
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled({ timeout: 40_000 });
    expect(await f.locator('#log li').allTextContents()).toEqual(await h.locator('#log li').allTextContents());
    const rows = async (g: typeof f) => (await g.locator('#list li').allTextContents()).map((t) => t.replace(' (you)', ''));
    expect(await rows(f)).toEqual(await rows(h));
  });

  test('a dropped message: the device asks for the game, and the answer sets it right', async ({ browser }) => {
    test.setTimeout(90_000);
    const maker = await newUser(browser);
    const id = (await publish(maker, { title: 'Ludo sync', kind: 'game', content: GAME }))!;
    await maker.goto(`/a/${id}`);
    const sk = (name: string) => maker.evaluate(([id, name]) => new Promise<number>((res) => {
      const w = window as unknown as { socks: { ws: WebSocket; got: { t: string; data?: string; you?: { id: string; name: string }; list?: { id: string; name: string }[] }[] }[] };
      w.socks ??= [];
      const s = { ws: new WebSocket(`ws://${location.host}/api/a/${id}/room/${name}`), got: [] as never[] };
      const i = w.socks.push(s) - 1;
      s.ws.onmessage = (e) => { const m = JSON.parse(e.data); s.got.push(m as never); if (m.t === 'hello') res(i); };
    }), [id, name]);
    const x = await sk('lu-drop');
    const got = () => maker.evaluate((i) => (window as unknown as { socks: { got: { t: string; data?: string; you?: { id: string; name: string }; list?: { id: string; name: string }[] }[] }[] }).socks[i].got, x);
    const say = (m: unknown) => maker.evaluate(([i, t]) => (window as unknown as { socks: { ws: WebSocket }[] }).socks[+i].ws.send(t as string), [String(x), JSON.stringify(m)]);
    const friend = await newUser(browser);
    await friend.goto(`/a/${id}`);
    const f = await join(friend, 'drop');
    await expect(f.locator('#who li')).toHaveCount(2);
    const me = (await got()).find((m) => m.t === 'hello')!.you!;
    const fr = (await got()).filter((m) => m.t === 'people').at(-1)!.list!.find((p) => p.id !== me.id)!;
    const st = (over: object) => ({ type: 'state', S: { players: [{ name: me.name, seat: 0, pid: me.id, tok: [-1, -1, -1, -1] }, { name: fr.name, seat: 2, pid: fr.id, tok: [-1, -1, -1, -1] }], turn: 0, phase: 'roll', roll: 0, sixes: 0, step: 5, places: [], log: ['start'], last: 1, ...over } });
    await say(st({}));
    await expect(f.locator('#log li')).toHaveText(['start']);
    // Steps 5 and 6 never arrive. The next roll says it was made at step 7.
    await say({ type: 'roll', n: 3, s: 7 });
    await expect.poll(async () => (await got()).some((m) => m.t === 'msg' && JSON.parse(m.data!).type === 'sync' && JSON.parse(m.data!).s === 5)).toBe(true);
    await maker.waitForTimeout(500);
    await expect(f.locator('#log li')).toHaveText(['start']); // the gap roll was not played
    // The answer is newer, so it is taken. An older one is not.
    await say(st({ step: 8, turn: 1, log: ['start', 'recovered'] }));
    await expect(f.locator('#log li').first()).toHaveText('recovered');
    await expect(f.getByRole('button', { name: /Roll the die/ })).toBeEnabled();
    // A sent game has only its last lines. The older ones on screen stay; a game with other lines replaces them.
    await say(st({ step: 9, turn: 1, log: ['recovered', 'next'] }));
    await expect(f.locator('#log li')).toHaveText(['next', 'recovered', 'start']);
    await say(st({ step: 10, turn: 1, log: [] }));
    await expect(f.locator('#log li')).toHaveCount(0);
    await say(st({ step: 11, turn: 1, log: ['recovered'] }));
    await expect(f.locator('#log li')).toHaveText(['recovered']);
    await say(st({ step: 2, turn: 0, log: ['old'] }));
    await maker.waitForTimeout(1200);
    await expect(f.locator('#log li').first()).toHaveText('recovered');
    // Nobody says anything more (the last message was lost): a quiet device still asks by itself.
    await expect.poll(async () => (await got()).some((m) => m.t === 'msg' && JSON.parse(m.data!).type === 'sync' && JSON.parse(m.data!).s === 11), { timeout: 15_000 }).toBe(true);
  });

  test('the host is the one behind: it asks, and takes the newer game from a seated player', async ({ browser }) => {
    test.setTimeout(90_000);
    type M = { t: string; data?: string; you?: { id: string; name: string }; list?: { id: string; name: string }[] };
    const host = await newUser(browser);
    const id = (await publish(host, { title: 'Ludo host behind', kind: 'game', content: GAME }))!;
    const h = await join(host, 'behind');
    await expect(h.locator('#who li')).toHaveCount(1);
    const other = await newUser(browser);
    await other.goto(`/a/${id}`);
    const x = await other.evaluate((id) => new Promise<number>((res) => {
      const w = window as unknown as { socks: { ws: WebSocket; got: M[] }[] };
      w.socks ??= [];
      const s = { ws: new WebSocket(`ws://${location.host}/api/a/${id}/room/lu-behind`), got: [] as M[] };
      const i = w.socks.push(s) - 1;
      s.ws.onmessage = (e) => { const m = JSON.parse(e.data); s.got.push(m); if (m.t === 'hello') res(i); };
    }), id);
    const got = () => other.evaluate((i) => (window as unknown as { socks: { got: M[] }[] }).socks[i].got, x);
    const say = (m: unknown) => other.evaluate(([i, t]) => (window as unknown as { socks: { ws: WebSocket }[] }).socks[+i].ws.send(t as string), [String(x), JSON.stringify(m)]);
    await expect(h.locator('#who li')).toHaveCount(2);
    await h.getByRole('button', { name: 'Start game' }).click();
    const hello = (await got()).find((m) => m.t === 'hello')!;
    const me = hello.you!, hostP = (await got()).filter((m) => m.t === 'people').at(-1)!.list!.find((p) => p.id !== me.id)!;
    await say({ type: 'roll', n: 3, s: 9 });   // made at step 9; the host is at step 1
    await expect.poll(async () => (await got()).some((m) => m.t === 'msg' && JSON.parse(m.data!).type === 'sync' && JSON.parse(m.data!).s === 1)).toBe(true);
    await say({ type: 'state', S: { players: [{ name: hostP.name, seat: 0, pid: hostP.id, tok: [-1, -1, -1, -1] }, { name: me.name, seat: 2, pid: me.id, tok: [-1, -1, -1, -1] }], turn: 1, phase: 'roll', roll: 0, sixes: 0, step: 10, places: [], log: ['ahead'], last: 1 } });
    await expect(h.locator('#log li').first()).toHaveText('ahead');
  });
});
