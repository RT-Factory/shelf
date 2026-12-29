import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newUser, publish } from './helpers';
import type { BrowserContext } from '@playwright/test';

// Kanban For Me, the planner (tests/fixtures/planner.html). Most tests open the page on its own, where it keeps
// its data in localStorage. They use a web address, not file://: Chromium sometimes gives two file:// tabs
// (or one tab after a reload) separate copies of localStorage that never meet.
// The tests that publish it check window.storage inside the locked frame.
const FILE = fileURLToPath(new URL('./fixtures/planner.html', import.meta.url));
const URL_ = 'https://planner.test/'; // never leaves the browser: open() answers it with FILE
const NOW = '2026-03-10T12:00:00Z'; // a Tuesday; London is on UTC in March

test.use({ timezoneId: 'Europe/London', locale: 'en-US' });

// newUser() opens its own context. Left open, its moving landscape keeps drawing and slows the tests after it.
test.afterEach(async ({ browser }) => { await Promise.all(browser.contexts().map((c) => c.close())); });

async function open(page: Page, time = NOW) {
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.clock.install({ time: new Date(time) });
  await page.route(URL_, (r) => r.fulfill({ path: FILE, contentType: 'text/html; charset=utf-8' }));
  await page.goto(URL_);
}
async function start(page: Page, name = 'Sam', habits: string[] = []) {
  await page.getByLabel('What should we call you?').fill(name);
  for (const h of habits) await page.getByLabel(h, { exact: true }).check();
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
}
async function go(page: Page, name: string) {
  const b = page.getByRole('button', { name, exact: true });
  if (await b.first().isVisible()) await b.first().click();
  else { await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name, exact: true }).click(); }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
const saved = (page: Page) => expect(page.locator('#status')).toHaveText('Saved');
const dialog = (page: Page) => page.getByRole('dialog');
const card = (page: Page, name: string) => page.locator('.hc').filter({ hasText: name });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('planner:main')!));

async function addHabit(page: Page, name: string, kind = 'Yes or no') {
  await page.getByRole('button', { name: 'Add a habit' }).click();
  await dialog(page).getByLabel('Name').fill(name);
  await dialog(page).getByLabel('Kind').selectOption({ label: kind });
}

const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const seedState = () => ({
  v: 1,
  profile: { name: 'Sam', currency: 'USD', weekStart: 1, areas: [{ id: 'a0', name: 'Health and body' }, { id: 'a1', name: 'Mind' }], scene: 'auto', collapsed: false, waterGoal: 8, setup: true },
  habits: [
    { id: 'h1', name: 'Read', icon: 'book', kind: 'time', target: 20, step: 10, unit: '', sched: { type: 'daily', days: [0, 1, 2, 3, 4, 5, 6], times: 3 }, area: 'a1', created: '2026-03-01' },
    { id: 'h2', name: 'Eat fruit', icon: 'apple', kind: 'count', target: 5, step: 1, unit: 'portions', sched: { type: 'daily', days: [0, 1, 2, 3, 4, 5, 6], times: 3 }, area: 'a0', created: '2026-03-01' },
    { id: 'h3', name: 'Stretch', icon: 'leaf', kind: 'check', target: 1, step: 1, unit: '', sched: { type: 'week', days: [0, 1, 2, 3, 4, 5, 6], times: 3 }, area: '', created: '2026-03-01' },
  ],
  log: { '2026-03-08': { h1: 20, h2: 5, h3: 1 }, '2026-03-09': { h1: 20, h2: 5 }, '2026-03-10': { h1: 10, h2: 2 } },
  days: { '2026-03-10': { water: 3, mood: 4, sleep: 7 } },
  tasks: [{ id: 't1', title: 'Call the dentist', date: '2026-03-10', done: false, doneOn: '', area: '' }, { id: 't2', title: 'Plan the trip', date: '', done: false, doneOn: '', area: '' }],
  events: [{ id: 'e1', title: 'Dinner with Ana', date: '2026-03-12', time: '19:30' }],
  goals: [
    { id: 'g1', title: 'Run a 10k', why: 'To feel strong', icon: 'run', area: 'a0', year: 2026, deadline: '2026-09-01', mode: 'ms', ms: [{ t: 'Run 2 km', done: true }, { t: 'Run 5 km', done: false }], start: 0, target: 1, current: 0, unit: '' },
    { id: 'g2', title: 'Read books', why: '', icon: 'book', area: '', year: 2026, deadline: '', mode: 'num', ms: [], start: 0, target: 12, current: 3, unit: 'books' },
  ],
  journal: { '2026-03-09': { text: 'A quiet day by the sea.', mood: 4 } },
  books: [{ id: 'b1', title: 'Dune', author: 'Frank Herbert', pages: 400, page: 100, status: 'reading', rating: 0, finished: '' }, { id: 'b2', title: 'Emma', author: '', pages: 300, page: 300, status: 'done', rating: 4, finished: '2026-02-01' }, { id: 'b3', title: 'Kim', author: '', pages: 0, page: 0, status: 'todo', rating: 0, finished: '' }],
  money: [{ id: 'm1', date: '2026-03-09', type: 'out', cents: 1250, cat: 'Food', note: 'Lunch' }, { id: 'm2', date: '2026-03-05', type: 'in', cents: 200000, cat: 'Pay', note: '' }],
  budgets: { Food: 1000 },
  vision: [{ id: 'p1', caption: 'The sea' }],
  notes: [{ id: 'n1', title: 'Ideas', body: 'Build a treehouse', pinned: true, updated: 1 }],
  reviews: [], draft: null, timer: null,
});
async function seed(page: Page, state: object = seedState()) {
  await page.addInitScript(([s, img]) => { if (!localStorage.getItem('planner:main')) { localStorage.setItem('planner:main', s); localStorage.setItem('planner:img:p1', img); } }, [JSON.stringify(state), IMG]);
}
const SECTIONS = ['Today', 'Calendar', 'Goals', 'Journal', 'Library', 'Money', 'Vision board', 'Notes', 'Sunday reset', 'Settings'];

test('first open: short setup, then the first habit moves the hiker up', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { name: 'Welcome to Kanban For Me' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Read', exact: true })).not.toBeChecked(); // nothing is picked for you
  await start(page, 'Sam', ['Read']);
  await expect(page.getByText('Add a habit to take')).toHaveCount(0);
  await expect(page.locator('.stats')).toContainText('0 of 1');
  await addHabit(page, 'Water');
  await dialog(page).getByLabel('Kind').selectOption({ label: 'Count something' });
  await dialog(page).getByLabel('Goal (number)').fill('3');
  await dialog(page).getByLabel('What you count').fill('glasses');
  await dialog(page).getByRole('button', { name: 'Add habit' }).click();
  for (let i = 0; i < 3; i++) await card(page, 'Water').getByRole('button').first().click();
  await expect(card(page, 'Water')).toContainText('3 / 3 glasses');
  await expect(page.locator('.stats')).toContainText('1 of 2');
  await expect(page.locator('#sky')).toHaveAttribute('data-climbed', '50');
  await expect(page.getByText('10 points today')).toBeVisible();
});

test('data is still there after a reload', async ({ page }) => {
  await open(page);
  await start(page, 'Ada', ['Write in your journal']);
  await card(page, 'Write in your journal').getByRole('button').first().click();
  await expect(card(page, 'Write in your journal')).toContainText('Done');
  await page.getByLabel('New task').fill('Buy stamps');
  await page.getByRole('button', { name: 'Add task' }).click();
  await saved(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ada');
  await expect(card(page, 'Write in your journal')).toContainText('Done');
  await expect(page.getByText('Buy stamps')).toBeVisible();
});

test.describe('dates and streaks', () => {
  test.use({ timezoneId: 'Pacific/Kiritimati' }); // UTC+14: the UTC date is a day behind
  test('the date is the local day, not the UTC day', async ({ page }) => {
    await open(page, '2026-03-10T10:30:00Z'); // 00:30 on 11 March there
    await start(page);
    await expect(page.getByText('Wednesday, March 11')).toBeVisible();
  });
});

test('streaks: today not done keeps it, a missed day breaks it, days off are skipped, midnight is noticed', async ({ page }) => {
  await open(page);
  await start(page, 'Sam', ['Write in your journal']);
  const c = card(page, 'Write in your journal');
  await c.getByRole('button').first().click();
  await expect(c.locator('.streak')).toContainText('1');
  // midnight passes while the page is open
  await page.clock.setSystemTime(new Date('2026-03-11T12:00:00Z'));
  await expect(page.getByText('Wednesday, March 11')).toBeVisible({ timeout: 10_000 });
  await expect(c).toContainText('Not yet');
  await expect(c.locator('.streak')).toContainText('1'); // today not done yet does not break it
  await c.getByRole('button').first().click();
  await expect(c.locator('.streak')).toContainText('2');
  // a whole day missed
  await page.clock.setSystemTime(new Date('2026-03-13T12:00:00Z'));
  await expect(page.getByText('Friday, March 13')).toBeVisible({ timeout: 10_000 });
  await expect(c.locator('.streak')).toHaveCount(0);
});

test('streaks: days a habit is not planned do not break it', async ({ page }) => {
  await open(page);
  await start(page);
  await addHabit(page, 'Gym');
  await dialog(page).getByLabel('How often').selectOption({ label: 'On chosen days' });
  await dialog(page).getByRole('checkbox', { name: /Tue/ }).check();
  await dialog(page).getByRole('checkbox', { name: /Thu/ }).check();
  for (const d of [/Sun/, /Mon/, /Wed/, /Fri/, /Sat/]) await dialog(page).getByRole('checkbox', { name: d }).uncheck();
  await dialog(page).getByRole('button', { name: 'Add habit' }).click();
  const c = card(page, 'Gym');
  await c.getByRole('button').first().click(); // Tuesday
  await page.clock.setSystemTime(new Date('2026-03-12T12:00:00Z')); // Thursday; Wednesday was a day off
  await expect(page.getByText('Thursday, March 12')).toBeVisible({ timeout: 10_000 });
  await c.getByRole('button').first().click();
  await expect(c.locator('.streak')).toContainText('2');
  await page.clock.setSystemTime(new Date('2026-03-13T12:00:00Z')); // Friday: not planned, so not shown
  await expect(page.getByText('Friday, March 13')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.hc').filter({ hasText: 'Gym' })).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2026-03-17T12:00:00Z')); // next Tuesday, not done yet: still 2
  await expect(page.getByText('Tuesday, March 17')).toBeVisible({ timeout: 10_000 });
  await expect(card(page, 'Gym').locator('.streak')).toContainText('2');
});

test('a goal with milestones', async ({ page }) => {
  await open(page);
  await start(page);
  await go(page, 'Goals');
  await expect(page.getByText('No goals yet')).toBeVisible();
  await page.getByRole('button', { name: 'New goal' }).click();
  await dialog(page).getByLabel('Goal', { exact: true }).fill('Run a 10k');
  await dialog(page).getByLabel('Why it matters').fill('To feel strong');
  await dialog(page).getByLabel('Milestones (one on each line)').fill('Run 2 km\nRun 5 km\nRun 10 km');
  await dialog(page).getByRole('button', { name: 'Add goal' }).click();
  const g = page.locator('.goal').filter({ hasText: 'Run a 10k' });
  await expect(g).toContainText('0%');
  await g.getByRole('checkbox', { name: 'Run 2 km' }).check();
  await expect(g).toContainText('33%');
  await saved(page);
  await page.reload();
  await go(page, 'Goals');
  await expect(page.locator('.goal').filter({ hasText: 'Run a 10k' })).toContainText('33%');
  // a goal measured by a number
  await page.getByRole('button', { name: 'New goal' }).click();
  await dialog(page).getByLabel('Goal', { exact: true }).fill('Save money');
  await dialog(page).getByRole('radio', { name: 'A number' }).check({ force: true });
  await dialog(page).getByRole('spinbutton', { name: 'Target' }).fill('200');
  await dialog(page).getByRole('button', { name: 'Add goal' }).click();
  await page.locator('.goal').filter({ hasText: 'Save money' }).getByRole('button', { name: 'Update progress' }).click();
  await dialog(page).getByLabel(/Where are you now/).fill('50');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.goal').filter({ hasText: 'Save money' })).toContainText('25%');
});

test('the Sunday reset, from start to finish', async ({ page }) => {
  await seed(page);
  await open(page);
  await go(page, 'Sunday reset');
  await expect(page.getByRole('heading', { name: '1. Look back' })).toBeVisible();
  await expect(page.locator('.big-ring')).toContainText('%');
  await page.getByLabel('What went well this week?').fill('I kept reading.');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: '2. Clear your head' })).toBeVisible();
  await page.getByLabel('Something on your mind').fill('Book the dentist');
  await page.getByLabel('Something on your mind').press('Enter');
  await expect(page.locator('.task').filter({ hasText: 'Book the dentist' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: '3. Goals' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Run 5 km' }).check();
  await page.getByLabel(/^Now/).fill('4');
  await page.getByLabel(/^Now/).press('Tab');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: '4. Plan the week' })).toBeVisible();
  await page.getByLabel('Day for Book the dentist').selectOption({ index: 2 }); // second day ahead
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Your focus for the week').fill('Finish the first draft');
  await page.getByRole('button', { name: 'Finish this review' }).click();
  await expect(page.getByText('Review saved')).toBeVisible();
  await page.getByRole('button', { name: /% of habits/ }).click();
  await expect(dialog(page)).toContainText('Finish the first draft');
  await expect(dialog(page)).toContainText('I kept reading.');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await saved(page);
  const s = await stored(page);
  expect(s.reviews).toHaveLength(1);
  expect(s.draft?.went ?? '').toBe(''); // a fresh, empty draft
  expect(s.tasks.find((t: { title: string }) => t.title === 'Book the dentist').date).toBe('2026-03-12');
  expect(s.goals[0].ms[1].done).toBe(true);
  expect(s.goals[1].current).toBe(4);
});

test('money, budgets and currencies', async ({ page }) => {
  await open(page);
  await start(page);
  await go(page, 'Money');
  await page.getByLabel('Amount (USD)').fill('12.50');
  await page.getByLabel('Note (optional)').fill('Lunch');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.tx').filter({ hasText: 'Lunch' })).toContainText('−$12.50');
  await saved(page);
  expect((await stored(page)).money[0].cents).toBe(12500); // whole thousandths, for every currency
  await page.getByLabel(/^Amount/).fill('12.555');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Type an amount, like 12.50.')).toBeVisible();
  await page.getByRole('radio', { name: 'In' }).check({ force: true });
  await page.getByLabel(/^Amount/).fill('100');
  await page.getByLabel('Category').selectOption('Pay');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.sum')).toContainText('$100.00');
  await expect(page.locator('.sum')).toContainText('$87.50'); // left over
  await page.getByRole('button', { name: 'Set budgets' }).click();
  await dialog(page).getByLabel('Food').fill('10');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  const bud = page.locator('.bud').filter({ hasText: 'Food' });
  await expect(bud).toContainText('$2.50 over budget'); // said in words, not only by colour
  await page.getByRole('button', { name: 'Set budgets' }).click();
  await dialog(page).getByLabel('Food').fill('50');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(bud).toContainText('$37.50 left');
  // a currency with no decimals
  await go(page, 'Settings');
  await page.getByLabel('Currency').selectOption('JPY');
  await go(page, 'Money');
  await page.getByLabel('Amount (JPY)').fill('1200');
  await page.getByLabel('Note (optional)').fill('Ramen');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.tx').filter({ hasText: 'Ramen' })).toContainText('¥1,200');
  await saved(page);
  expect((await stored(page)).money.find((m: { note: string }) => m.note === 'Ramen').cents).toBe(1200000);
  await page.getByLabel(/^Amount/).fill('12.5');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Type a whole amount')).toBeVisible();
});

test('a picture is shrunk before it is saved', async ({ page }) => {
  await open(page);
  await start(page);
  await go(page, 'Vision board');
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
    const x = c.getContext('2d')!; const g = x.createLinearGradient(0, 0, 1600, 1200); g.addColorStop(0, '#fa0'); g.addColorStop(1, '#04a');
    x.fillStyle = g; x.fillRect(0, 0, 1600, 1200);
    for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${(i * 37) % 360} 70% 50%)`; x.beginPath(); x.arc((i * 211) % 1600, (i * 97) % 1200, 20 + (i % 50), 0, 7); x.fill(); }
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByRole('button', { name: 'Add a picture' }).click();
  await dialog(page).getByLabel('Picture').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await dialog(page).getByLabel('Caption (optional)').fill('My place');
  await dialog(page).getByRole('button', { name: 'Add picture' }).click();
  const img = page.getByRole('img', { name: 'My place' });
  await expect(img).toBeVisible();
  const info = await page.evaluate(() => {
    const k = Object.keys(localStorage).filter((x) => x.startsWith('planner:img:'));
    const url = localStorage.getItem(k[0])!;
    return { n: k.length, len: url.length, type: url.slice(0, 15) };
  });
  expect((await stored(page)).vision).toHaveLength(1); // the record is saved straight after the picture, not later
  expect(info.n).toBe(1);
  expect(info.len).toBeLessThanOrEqual(45000);
  expect(info.type).toMatch(/^data:image\/(webp|jpeg)/);
  expect(await img.evaluate((i: HTMLImageElement) => Math.max(i.naturalWidth, i.naturalHeight))).toBeLessThanOrEqual(480);
  await saved(page);
  await page.reload();
  await go(page, 'Vision board');
  await expect(page.getByRole('img', { name: 'My place' })).toBeVisible();
  // a file that is not a picture
  await page.getByRole('button', { name: 'Add a picture' }).click();
  await dialog(page).getByLabel('Picture').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await dialog(page).getByRole('button', { name: 'Add picture' }).click();
  await expect(dialog(page)).toContainText('Please pick a picture.');
});

test('the 12 picture limit is clear', async ({ page }) => {
  const s = seedState();
  s.vision = Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, caption: 'Pic ' + i }));
  await seed(page, s);
  await open(page);
  await go(page, 'Vision board');
  await expect(page.getByRole('button', { name: 'Add a picture' })).toBeDisabled();
  await expect(page.getByText('12 of 12 used')).toBeVisible();
});

test('download my data, then load it into another browser', async ({ page, browser }, info) => {
  await open(page);
  await start(page, 'Zoe', ['Read']);
  await go(page, 'Notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await page.getByLabel('Title').fill('Backup me');
  await saved(page);
  await go(page, 'Settings');
  await expect(page.getByText('Your data lives only in this browser.')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).click()]);
  expect(dl.suggestedFilename()).toBe('kanban-for-me-2026-03-10.json');
  const file = info.outputPath('backup.json');
  await dl.saveAs(file);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  expect(json.app).toBe('night-sky-planner');
  expect(json.data.profile.name).toBe('Zoe');

  const other = await (await browser.newContext({ timezoneId: 'Europe/London', locale: 'en-US' })).newPage();
  await open(other);
  await start(other, 'Someone else');
  await go(other, 'Settings');
  await other.locator('#restorefile').setInputFiles(file);
  await expect(dialog(other)).toContainText('replaces everything');
  await expect(dialog(other)).toContainText('1 habit');
  await dialog(other).getByRole('button', { name: 'Cancel' }).click();
  expect((await stored(other)).profile.name).toBe('Someone else'); // asked first, nothing changed
  await other.locator('#restorefile').setInputFiles(file);
  await expect(dialog(other)).toContainText('replaces everything');
  await other.locator('#dlg').dispatchEvent('close'); // a slow browser reports the cancelled dialog's close only now: it must not cancel this one
  await dialog(other).getByRole('button', { name: 'Replace my data' }).click();
  await go(other, 'Today');
  await expect(other.getByRole('heading', { level: 1 })).toContainText('Zoe');
  await go(other, 'Notes');
  await expect(other.getByText('Backup me').first()).toBeVisible();
});

test('a bad backup file is refused and nothing changes', async ({ page }, info) => {
  await open(page);
  await start(page, 'Keep me');
  await go(page, 'Settings');
  const bad = (name: string, body: string) => { const f = join(mkdtempSync(join(tmpdir(), 'pl-')), name); writeFileSync(f, body); return f; };
  const cases: [string, string, RegExp][] = [
    ['text.json', 'not json at all', /not a planner backup/],
    ['other.json', JSON.stringify({ hello: 1 }), /not a planner backup/],
    ['shape.json', JSON.stringify({ app: 'night-sky-planner', version: 1, data: { habits: 'nope' } }), /has a problem/],
    ['date.json', JSON.stringify({ app: 'night-sky-planner', version: 1, data: { tasks: [{ id: 'a', title: 'x', date: '2026-13-45' }] } }), /has a problem/],
    ['newer.json', JSON.stringify({ app: 'night-sky-planner', version: 3, data: {} }), /different version/],
    ['pic.json', JSON.stringify({ app: 'night-sky-planner', version: 1, data: { vision: [{ id: 'p1', caption: '' }] }, images: { p1: 'data:text/html;base64,PGI+' } }), /not a picture/],
  ];
  for (const [name, body, msg] of cases) {
    await page.locator('#restorefile').setInputFiles(bad(name, body));
    await expect(page.locator('#toast')).toHaveText(msg);
    await expect(dialog(page)).toBeHidden();
  }
  expect((await stored(page)).profile.name).toBe('Keep me');
  void info;
});

test('broken saved data is not overwritten and does not stop the planner opening', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('planner:main', '{"v":1,"habits":"broken"'));
  await open(page);
  await expect(page.getByRole('heading', { name: 'We could not read your saved data' })).toBeVisible();
  await expect(page.getByText('Nothing was changed or deleted.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('planner:main'))).toBe('{"v":1,"habits":"broken"');
  await page.getByRole('button', { name: 'Start fresh' }).click(); // asks first
  await expect(dialog(page)).toContainText('replaced');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => localStorage.getItem('planner:main'))).toBe('{"v":1,"habits":"broken"');
});

test('a failed save is shown and keeps what was saved before', async ({ page }) => {
  await open(page);
  await start(page, 'Sam');
  await saved(page);
  const before = await page.evaluate(() => localStorage.getItem('planner:main'));
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('The space is full.'); }; });
  await page.getByLabel('New task').fill('Will not save');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'not saved yet' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('planner:main'))).toBe(before);
});

test('text typed by people is never run as code', async ({ page }) => {
  const evil = '<img src=x onerror=__pwned=1>';
  const s = seedState();
  s.profile.name = evil;
  s.notes[0].body = '<script>window.__pwned=2</script>';
  s.habits[0].name = evil;
  s.goals[0].title = evil;
  s.notes[0].title = evil;
  s.vision = [{ id: 'p1', caption: evil }];
  await seed(page, s);
  await open(page);
  await page.getByLabel('New task').fill(evil);
  await page.getByRole('button', { name: 'Add task' }).click();
  for (const n of ['Goals', 'Notes', 'Vision board', 'Journal', 'Calendar', 'Today']) await go(page, n);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  await expect(page.getByText('<img src=x onerror=', { exact: false }).first()).toBeVisible();
  // a picture in a loaded file must really be a picture
  await page.evaluate(() => localStorage.setItem('planner:img:p1', 'javascript:alert(1)'));
  await go(page, 'Vision board');
  await page.reload();
  await go(page, 'Vision board');
  await expect(page.locator('.vcard img')).toHaveCount(0);
});

test('every section passes the accessibility check', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // cards that are still fading in have no fair contrast
  await open(page);
  const axe = async (label: string) => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${label}: ${v.id} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
  };
  for (const s of SECTIONS) { await go(page, s); await axe(s); await page.screenshot({ path: test.info().outputPath(`d-${s}.png`), fullPage: true }); }
  await go(page, 'Sunday reset');
  for (const step of ['Clear your head', 'Goals', 'Plan the week', 'Close the week']) { await page.getByRole('button', { name: new RegExp(`^\\d ${step}`) }).click(); await axe('Reset ' + step); }
  await go(page, 'Today');
  await page.getByRole('button', { name: 'Add a habit' }).click();
  await axe('Habit dialog');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await expect(dialog(page)).toContainText('Quick add');
  await axe('Quick add');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Night sky' }).click(); // the light text theme
  for (const s of SECTIONS) { await go(page, s); await axe(s + ' at night'); }
});

test('Ctrl+K opens quick add, and keys alone can tick a habit', async ({ page }) => {
  await seed(page);
  await open(page);
  await page.keyboard.press('Control+k');
  await dialog(page).getByLabel('Title').fill('Pay the bill');
  await page.keyboard.press('Enter');
  await expect(page.locator('.task').filter({ hasText: 'Pay the bill' })).toBeVisible();
  await card(page, 'Eat fruit').getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  await expect(card(page, 'Eat fruit')).toContainText('3 / 5');
  await expect(card(page, 'Eat fruit').getByRole('button').first()).toBeFocused(); // focus stays after the screen redraws
});

test('no sideways scrolling at 390px, and the bottom bar works', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await open(page);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const s of SECTIONS) { await go(page, s); expect(await wide(), s).toBeLessThanOrEqual(0); await page.screenshot({ path: test.info().outputPath(`m-${s}.png`), fullPage: true }); }
  await go(page, 'Sunday reset');
  for (const step of ['Clear your head', 'Goals', 'Plan the week', 'Close the week']) { await page.getByRole('button', { name: new RegExp(`^\\d ${step}`) }).click(); expect(await wide(), step).toBeLessThanOrEqual(0); }
  await go(page, 'Today');
  await page.getByRole('button', { name: 'Add a habit' }).click();
  expect(await wide()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath('m-dialog.png') });
});

test('the menu collapses and the timer adds minutes', async ({ page }) => {
  await seed(page);
  await open(page);
  await page.getByRole('button', { name: 'Collapse the menu' }).click();
  await expect(page.locator('.app.collapsed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Calendar' })).toBeVisible();
  await page.getByRole('button', { name: 'Start the timer for Read' }).click();
  await page.clock.fastForward(5 * 60 * 1000);
  await page.getByRole('button', { name: 'Stop the timer for Read' }).click();
  await expect(card(page, 'Read')).toContainText('15m / 20m');
});

test('keeps its data with window.storage inside the locked frame, and downloads there', async ({ browser }, info) => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');
  test.setTimeout(120_000);
  const page = await newUser(browser);
  await page.context().route('https://fonts.googleapis.com/**', (r) => r.abort());
  const id = (await publish(page, { title: 'Kanban For Me', kind: 'tool', content: readFileSync(FILE, 'utf8') }))!;
  expect(id).toBeTruthy();
  const f = page.frameLocator('iframe.frame');
  await f.getByLabel('What should we call you?').fill('Frame');
  await f.getByLabel('Read', { exact: true }).check();
  await f.getByRole('button', { name: 'Start planning' }).click();
  await f.locator('.hc').filter({ hasText: 'Read' }).getByRole('button').first().click();
  await expect(f.locator('#status')).toHaveText('Saved');
  await page.reload();
  await expect(f.getByRole('heading', { level: 1 })).toContainText('Frame');
  await expect(f.locator('.hc').filter({ hasText: 'Read' })).toContainText('10m / 20m');
  expect(await f.locator('body').evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('planner:')))).toEqual([]); // not in localStorage
  await f.getByRole('button', { name: 'Settings', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), f.getByRole('button', { name: 'Download my data' }).click()]);
  const file = info.outputPath('frame.json');
  await dl.saveAs(file);
  expect(JSON.parse(readFileSync(file, 'utf8')).data.profile.name).toBe('Frame');
});


// ---- two tabs, backups near the limit, damaged data, the scene
const PIC = (n: number) => 'data:image/jpeg;base64,' + 'A'.repeat(n);
const QUOTA = () => {
  // the same 1 MB rule the host applies, and a switch to make the main record fail
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string) {
    if (String(k).startsWith('planner:')) {
      let n = String(k).length + String(v).length;
      for (let i = 0; i < localStorage.length; i++) { const kk = localStorage.key(i)!; if (kk.startsWith('planner:') && kk !== k) n += kk.length + localStorage.getItem(kk)!.length; }
      if (n > 1000000) throw new DOMException('full', 'QuotaExceededError');
      if ((window as unknown as { __failMain?: boolean }).__failMain && k === 'planner:main') throw new Error('disk error');
    }
    return set.call(this, k, v);
  };
};
const twoTabs = async (browser: import('@playwright/test').Browser) => {
  const ctx: BrowserContext = await browser.newContext({ timezoneId: 'Europe/London', locale: 'en-US' });
  await ctx.addInitScript(([s, img]) => { if (!localStorage.getItem('planner:main')) { localStorage.setItem('planner:main', s); localStorage.setItem('planner:img:p1', img); } }, [JSON.stringify(seedState()), IMG]);
  const a = await ctx.newPage(), b = await ctx.newPage();
  await open(a); await open(b);
  return [a, b] as const;
};
const addTask = async (p: Page, t: string) => { await p.getByLabel('New task').fill(t); await p.getByRole('button', { name: 'Add task' }).click(); };

test('two tabs: a tab that has nothing unsaved quietly takes the newer data', async ({ browser }) => {
  const [a, b] = await twoTabs(browser);
  await addTask(a, 'From tab one');
  await saved(a);
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(b.getByText('From tab one')).toBeVisible();
  await expect(b.getByRole('alert')).toHaveCount(0);
  await addTask(b, 'From tab two');
  await saved(b);
  const s = await stored(b);
  expect(s.tasks.map((t: { title: string }) => t.title)).toEqual(expect.arrayContaining(['From tab one', 'From tab two']));
});

test('two tabs: a tab with unsaved typing never overwrites newer data, and the person chooses', async ({ browser }) => {
  const [a, b] = await twoTabs(browser);
  await addTask(a, 'From tab one');
  await saved(a);
  await addTask(b, 'From tab two'); // b still has the old copy
  await expect(b.getByRole('alert')).toContainText('Another tab saved newer changes');
  let s = await stored(b);
  expect(s.tasks.map((t: { title: string }) => t.title)).toContain('From tab one');
  expect(s.tasks.map((t: { title: string }) => t.title)).not.toContain('From tab two');
  await b.getByRole('button', { name: 'Keep mine' }).click();
  await b.getByRole('dialog').getByRole('button', { name: 'Keep mine' }).click();
  await saved(b);
  s = await stored(b);
  expect(s.tasks.map((t: { title: string }) => t.title)).toContain('From tab two');
  // and the other way round
  await addTask(a, 'Third'); // a is now behind
  await expect(a.getByRole('alert')).toContainText('Another tab saved newer changes');
  await a.getByRole('button', { name: 'Use the other tab’s version' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Use the other version' }).click();
  await expect(a.getByText('From tab two')).toBeVisible();
  await expect(a.getByText('Third')).toHaveCount(0);
  await expect(a.getByRole('alert')).toHaveCount(0);
});

test('two tabs, in the real locked frame', async ({ browser }) => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');
  test.setTimeout(120_000);
  const a = await newUser(browser);
  await a.context().route('https://fonts.googleapis.com/**', (r) => r.abort());
  const id = (await publish(a, { title: 'Kanban For Me', kind: 'tool', content: readFileSync(FILE, 'utf8') }))!;
  const fa = a.frameLocator('iframe.frame');
  await fa.getByLabel('What should we call you?').fill('Frame');
  await fa.getByRole('button', { name: 'Start planning' }).click();
  await expect(fa.locator('#status')).toHaveText('Saved');
  const b = await a.context().newPage();
  await b.goto(`/a/${id}`);
  const fb = b.frameLocator('iframe.frame');
  await expect(fb.getByRole('heading', { level: 1 })).toContainText('Frame');
  const add = async (f: typeof fa, t: string) => { await f.getByLabel('New task').fill(t); await f.getByRole('button', { name: 'Add task' }).click(); };
  await add(fa, 'From tab one');
  await expect(fa.locator('#status')).toHaveText('Saved');
  await add(fb, 'From tab two'); // b has the old copy
  // tab two either takes tab one's data quietly when it wakes, or stops and asks: it never overwrites
  await expect(fb.getByText('From tab one').or(fb.getByRole('alert'))).toBeVisible();
  await a.reload();
  await expect(fa.getByText('From tab one')).toBeVisible(); // what tab one saved is still there
});

test.describe('near the 1 MB limit', () => {
  const oldState = () => { const s = seedState(); s.profile.name = 'Old'; s.vision = Array.from({ length: 12 }, (_, i) => ({ id: 'o' + i, caption: 'old' + i })); return s; };
  const backupFile = () => {
    const d = seedState(); d.profile.name = 'Backup'; d.vision = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i, caption: 'new' + i }));
    const images = Object.fromEntries(d.vision.map((v) => [v.id, PIC(44000)]));
    const f = join(mkdtempSync(join(tmpdir(), 'pl-')), 'backup.json');
    writeFileSync(f, JSON.stringify({ app: 'night-sky-planner', version: 1, data: d, images }));
    return f;
  };
  const prep = async (page: Page) => {
    await page.addInitScript(([s]) => { if (!localStorage.getItem('planner:main')) { localStorage.setItem('planner:main', s); for (let i = 0; i < 12; i++) localStorage.setItem('planner:img:o' + i, 'data:image/jpeg;base64,' + 'B'.repeat(44000)); } }, [JSON.stringify(oldState())]);
    await page.addInitScript(QUOTA);
    await open(page);
    await go(page, 'Settings');
  };
  test('a backup that fits on its own always loads', async ({ page }) => {
    await prep(page);
    await page.locator('#restorefile').setInputFiles(backupFile());
    await dialog(page).getByRole('button', { name: 'Replace my data' }).click();
    await expect(page.locator('#toast')).toHaveText('Your data was loaded.');
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('planner:img:')).sort());
    expect(keys).toHaveLength(12);
    expect(keys.every((k) => k.includes(':b'))).toBe(true);
    expect((await stored(page)).profile.name).toBe('Backup');
  });
  test('if a step fails in the middle the old data comes back untouched', async ({ page }) => {
    await prep(page);
    await page.locator('#restorefile').setInputFiles(backupFile());
    await page.evaluate(() => { (window as unknown as { __failMain: boolean }).__failMain = true; });
    await dialog(page).getByRole('button', { name: 'Replace my data' }).click();
    await expect(page.locator('#toast')).toContainText('your data is unchanged');
    const r = await page.evaluate(() => ({
      keys: Object.keys(localStorage).filter((k) => k.startsWith('planner:img:')).sort(),
      same: Array.from({ length: 12 }, (_, i) => localStorage.getItem('planner:img:o' + i) === 'data:image/jpeg;base64,' + 'B'.repeat(44000)).every(Boolean),
      name: JSON.parse(localStorage.getItem('planner:main')!).profile.name,
    }));
    expect(r.keys).toHaveLength(12);
    expect(r.keys.every((k) => k.includes(':o'))).toBe(true);
    expect(r.same).toBe(true);
    expect(r.name).toBe('Old');
    await go(page, 'Today');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Old'); // still showing the old data
  });
});

test('picture cleanup keeps a picture another tab just recorded', async ({ page }) => {
  await seed(page);
  await open(page);
  await page.evaluate((img) => {
    const m = JSON.parse(localStorage.getItem('planner:main')!); m.rev = 5; m.vision.push({ id: 'zz', caption: 'new' }); // as if another tab saved it
    localStorage.setItem('planner:img:zz', img); localStorage.setItem('planner:main', JSON.stringify(m)); localStorage.setItem('planner:img:orphan', img);
  }, IMG);
  await page.clock.fastForward(16_000);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('planner:img:orphan'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('planner:img:zz'))).not.toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('planner:img:p1'))).not.toBeNull();
});

test('one bad saved item does not block the planner, and the original is kept until you say so', async ({ page }) => {
  const s = seedState() as Record<string, unknown>;
  (s.habits as unknown[]).push({ id: 'bad', name: '' });
  (s.money as unknown[]).push({ id: 'badm', date: 'nope', type: 'out', cents: 5, cat: 'Food' });
  const raw = JSON.stringify(s);
  await page.addInitScript((r) => { if (!localStorage.getItem('planner:main')) localStorage.setItem('planner:main', r); }, raw);
  await open(page);
  await expect(page.getByRole('alert')).toContainText('2 saved items could not be read');
  await expect(card(page, 'Read')).toBeVisible(); // the valid items are all there
  await addTask(page, 'While paused');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => localStorage.getItem('planner:main'))).toBe(raw); // the original is untouched
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download what is saved' }).click()]);
  expect(readFileSync((await dl.path())!, 'utf8')).toBe(raw);
  await page.getByRole('button', { name: 'Continue and save' }).click();
  await dialog(page).getByRole('button', { name: 'Continue and save' }).click();
  await saved(page);
  const n = await stored(page);
  expect(n.habits).toHaveLength(3);
  expect(n.money).toHaveLength(2);
  expect(n.tasks.some((t: { title: string }) => t.title === 'While paused')).toBe(true);
});

test('a save refused because the storage is full says so in the planner (locked frame)', async ({ browser }) => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');
  test.setTimeout(120_000);
  const page = await newUser(browser);
  await page.context().route('https://fonts.googleapis.com/**', (r) => r.abort());
  await publish(page, { title: 'Kanban For Me', kind: 'tool', content: readFileSync(FILE, 'utf8') });
  const f = page.frameLocator('iframe.frame');
  await f.getByLabel('What should we call you?').fill('Full');
  await f.getByRole('button', { name: 'Start planning' }).click();
  await expect(f.locator('#status')).toHaveText('Saved');
  await f.locator('body').evaluate(() => (window as unknown as { storage: { set: (k: string, v: string, s: boolean) => Promise<unknown> } }).storage.set('pad', 'x'.repeat(1_030_000), false));
  await f.getByRole('button', { name: 'Notes', exact: true }).click();
  await f.getByRole('button', { name: 'New note' }).click();
  await f.locator('#ntb').fill('y'.repeat(60_000));
  await expect(f.getByRole('alert')).toContainText('no space left');
  await f.locator('body').evaluate(() => (window as unknown as { storage: { delete: (k: string, s: boolean) => Promise<unknown> } }).storage.delete('pad', false));
  await f.getByRole('button', { name: 'Try again' }).click();
  await expect(f.locator('#status')).toHaveText('Saved');
  await expect(f.getByRole('alert')).toHaveCount(0);
});

test('the landscape: four skies, words stay readable on it, and the hiker stands where the habits are', async ({ page }) => {
  test.setTimeout(120_000);
  const s = seedState();
  s.habits = Array.from({ length: 14 }, (_, i) => ({ ...s.habits[0], id: 'k' + i, name: 'Habit ' + i }));
  s.log = { '2026-03-10': Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['k' + i, 20])) } as never;
  await seed(page, s);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const hide = '.scene .txt>*,.pagehead>div>*{visibility:hidden!important}';
  /** The lowest contrast between the text colour and any pixel behind the words, line by line. */
  const contrast = async (sel: string) => {
    const boxes = await page.locator(sel).evaluate((e) => [...e.children].flatMap((c) => { const g = document.createRange(); g.selectNodeContents(c); return [...g.getClientRects()]; })
      .filter((r) => r.width > 1 && r.height > 1).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })));
    let low = 21;
    for (const box of boxes) low = Math.min(low, await behind(box));
    return low;
  };
  const behind = async (box: { x: number; y: number; width: number; height: number }) => {
    const tag = await page.addStyleTag({ content: hide });
    const png = (await page.screenshot({ clip: box })).toString('base64');
    const out = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const [r, g, b] = getComputedStyle(document.body).color.match(/\d+/g)!.map(Number), t = lum(r, g, b);
      const all: number[] = [];
      for (let i = 0; i < d.length; i += 4) { const q = lum(d[i], d[i + 1], d[i + 2]); all.push((Math.max(t, q) + 0.05) / (Math.min(t, q) + 0.05)); }
      return all.sort((m, n) => m - n)[Math.floor(all.length * 0.005)]; // a star or two behind a word is fine: skip the worst 0.5%
    }, png);
    await tag.evaluate((e) => (e as Element).remove());
    return out;
  };
  await expect(page.locator('#sky')).toHaveAttribute('data-climbed', '64');
  for (const size of [{ width: 1280, height: 800 }, { width: 800, height: 600 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const sky of ['Morning', 'Day', 'Evening', 'Night']) {
      await go(page, 'Today');
      await page.getByRole('button', { name: `${sky} sky` }).click();
      await expect(page.locator('html')).toHaveAttribute('data-sky', sky.toLowerCase());
      await expect(page.locator('.scene h1')).toContainText(sky === 'Day' ? 'afternoon' : sky.toLowerCase());
      await page.screenshot({ path: test.info().outputPath(`scene-${size.width}-${sky}.png`) });
      expect.soft(await contrast('.scene .txt'), `${sky} at ${size.width}px`).toBeGreaterThanOrEqual(4.5);
      // the controls never cover the hiker
      const a = (await page.locator('.ctl').boundingBox())!, h = (await page.locator('#hiker').boundingBox())!;
      expect.soft(h.y >= a.y + a.height || h.x + h.width <= a.x, `hiker, ${sky} at ${size.width}px`).toBe(true);
      await go(page, 'Vision board');
      expect.soft(await contrast('.pagehead>div'), `title, ${sky} at ${size.width}px`).toBeGreaterThanOrEqual(4.5);
    }
  }
  await go(page, 'Today');
  await page.getByRole('button', { name: /^Auto/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-sky', 'day'); // it is noon
});

test('turning the phone does not wipe what was typed on the first screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByLabel('What should we call you?').fill('Sam');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(300);
  await expect(page.getByLabel('What should we call you?')).toHaveValue('Sam');
});

test('habits can be shown by to do and done, and the word for the year is kept', async ({ page }) => {
  await seed(page);
  await open(page);
  const n = await page.locator('.hc').count();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const done = await page.locator('.hc').count();
  await page.getByRole('button', { name: 'To do', exact: true }).click();
  expect(await page.locator('.hc').count()).toBe(n - done);
  await go(page, 'Settings');
  await page.getByLabel('Your word for 2026').fill('Grow');
  await saved(page);
  await page.reload();
  await expect(page.getByText('My word for 2026 is Grow')).toBeVisible();
});

// ---- second review: deleting everything, currency scale, saving at once, Sunday reset, loading from the first screen
const v1Backup = (info: import('@playwright/test').TestInfo) => {
  const f = info.outputPath('old.json');
  writeFileSync(f, JSON.stringify({ app: 'night-sky-planner', version: 1, saved: '2026-03-01', data: seedState(), images: { p1: IMG } }));
  return f;
};

test('Delete everything in one tab never lets another tab write the old data back', async ({ browser }) => {
  const [a, b] = await twoTabs(browser);
  await go(a, 'Settings');
  await a.getByRole('button', { name: 'Delete everything' }).click();
  await dialog(a).getByRole('button', { name: 'Delete everything' }).click();
  await expect(a.getByRole('heading', { name: 'Welcome to Kanban For Me' })).toBeVisible();
  const gone = await a.evaluate(() => ({ main: JSON.parse(localStorage.getItem('planner:main')!), keys: Object.keys(localStorage).filter((k) => k.startsWith('planner:')) }));
  expect(gone.keys).toEqual(['planner:main']);       // pictures are gone, a blank record stays
  expect(gone.main.rev).toBeGreaterThan(0);
  expect(gone.main.tasks).toEqual([]);
  // tab two has unsaved work: it asks, and writes nothing
  await addTask(b, 'Old tab edit');
  await expect(b.getByRole('alert')).toContainText('Another tab saved newer changes');
  expect((await stored(b)).tasks).toEqual([]);
  // another tab with nothing unsaved goes to the first-open setup
  const c = await b.context().newPage();
  await open(c);
  await expect(c.getByRole('heading', { name: 'Welcome to Kanban For Me' })).toBeVisible();
});

test('a saved record that has vanished is never silently written over', async ({ browser }) => {
  const [a, b] = await twoTabs(browser);
  await addTask(a, 'Make a revision');
  await saved(a);
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(b.getByText('Make a revision')).toBeVisible();
  await a.evaluate(() => localStorage.clear());               // emptied from outside
  await addTask(b, 'After the clear');                          // unsaved work in b
  await expect(b.getByRole('alert')).toContainText('deleted in another tab');
  expect(await b.evaluate(() => localStorage.getItem('planner:main'))).toBeNull();
  await b.getByRole('button', { name: 'Start with an empty planner' }).click();
  await dialog(b).getByRole('button', { name: 'Start empty' }).click();
  await expect(b.getByRole('heading', { name: 'Welcome to Kanban For Me' })).toBeVisible();
  // and with nothing unsaved the tab goes to the setup by itself
  await start(b, 'New');
  await saved(b);
  await b.evaluate(() => localStorage.clear());
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(b.getByRole('heading', { name: 'Welcome to Kanban For Me' })).toBeVisible();
});

test('changing the currency changes the sign only, and old data moves to thousandths', async ({ page }) => {
  await seed(page, seedState());                                  // version 1: cents
  await open(page);
  await go(page, 'Money');
  await expect(page.locator('.tx').filter({ hasText: 'Lunch' })).toContainText('$12.50');
  await go(page, 'Settings');
  await expect(page.getByText('This changes the sign only. Amounts are not converted.')).toBeVisible();
  await page.getByLabel('Currency').selectOption('JPY');
  await go(page, 'Money');
  await page.getByLabel('Amount (JPY)').fill('12.5');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Type a whole amount')).toBeVisible();
  await saved(page);
  let s = await stored(page);
  expect(s.v).toBe(2);
  expect(s.money.find((m: { id: string }) => m.id === 'm1').cents).toBe(12500);
  expect(s.money.find((m: { id: string }) => m.id === 'm2').cents).toBe(2000000);
  expect(s.budgets.Food).toBe(10000);
  await go(page, 'Settings');
  await page.getByLabel('Currency').selectOption('USD');
  await go(page, 'Money');
  await expect(page.locator('.tx').filter({ hasText: 'Lunch' })).toContainText('$12.50');
  await saved(page);
  expect(await stored(page)).toEqual({ ...s, profile: { ...s.profile, currency: 'USD' }, rev: (await stored(page)).rev });   // nothing changed but the revision
  // three decimals
  await go(page, 'Settings');
  await page.getByLabel('Currency').selectOption('KWD');
  await go(page, 'Money');
  await page.getByLabel('Amount (KWD)').fill('1.2345');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Type an amount, like 12.50.')).toBeVisible();
  await page.getByLabel('Amount (KWD)').fill('1.234');
  await page.getByLabel('Note (optional)').fill('Tea');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.tx').filter({ hasText: 'Tea' })).toContainText('1.234');
  await saved(page);
  s = await stored(page);
  expect(s.money.find((m: { note: string }) => m.note === 'Tea').cents).toBe(1234);
  await go(page, 'Settings');
  await page.getByLabel('Currency').selectOption('USD');
  await page.getByLabel('Currency').selectOption('KWD');
  await saved(page);
  expect((await stored(page)).money.find((m: { note: string }) => m.note === 'Tea').cents).toBe(1234);
});

test('an old backup file (version 1) is moved to thousandths when loaded', async ({ page }, info) => {
  await open(page);
  await page.getByRole('button', { name: 'Load my data' }).click({ trial: true });   // on the first screen, before any setup
  await page.locator('#restorefile').setInputFiles(v1Backup(info));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sam');          // no question first: there is nothing to replace
  await expect(dialog(page)).toHaveCount(0);
  await saved(page);
  const s = await stored(page);
  expect(s.v).toBe(2);
  expect(s.money.find((m: { id: string }) => m.id === 'm1').cents).toBe(12500);
  await go(page, 'Money');
  await expect(page.locator('.tx').filter({ hasText: 'Lunch' })).toContainText('$12.50');
});

test('single actions save at once, and a reload straight after loses nothing', async ({ page }) => {
  await open(page);
  await start(page, 'Quick');
  await addTask(page, 'Just before reload');
  await page.reload();
  await expect(page.getByText('Just before reload')).toBeVisible();
  await go(page, 'Notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await page.getByLabel('Title').fill('Typed then gone');      // typing: waits a moment, but leaving still writes it
  await page.reload();
  await go(page, 'Notes');
  await expect(page.getByText('Typed then gone').first()).toBeVisible();
});

test('a task added just before reloading is kept in the locked frame', async ({ browser }) => {
  test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');
  test.setTimeout(120_000);
  const page = await newUser(browser);
  await page.context().route('https://fonts.googleapis.com/**', (r) => r.abort());
  await publish(page, { title: 'Kanban For Me', kind: 'tool', content: readFileSync(FILE, 'utf8') });
  const f = page.frameLocator('iframe.frame');
  await f.getByLabel('What should we call you?').fill('Frame');
  await f.getByRole('button', { name: 'Start planning' }).click();
  await expect(f.locator('#status')).toHaveText('Saved');
  await f.getByLabel('New task').fill('Right before reload');
  await f.getByRole('button', { name: 'Add task' }).click();
  await page.reload();
  await expect(f.getByText('Right before reload')).toBeVisible();
});

test('Sunday reset: a "times a week" habit made today is not counted as 0 of 3', async ({ page }) => {
  const st = seedState() as ReturnType<typeof seedState> & { habits: Array<Record<string, unknown>> };
  st.habits = [
    { id: 'w1', name: 'Swim', icon: 'leaf', kind: 'check', target: 1, step: 1, unit: '', sched: { type: 'week', days: [0, 1, 2, 3, 4, 5, 6], times: 3 }, area: '', created: '2026-03-10' },
    { id: 'w2', name: 'Not yet', icon: 'leaf', kind: 'check', target: 1, step: 1, unit: '', sched: { type: 'week', days: [0, 1, 2, 3, 4, 5, 6], times: 3 }, area: '', created: '2026-03-11' },
    { id: 'w3', name: 'Yoga', icon: 'leaf', kind: 'check', target: 1, step: 1, unit: '', sched: { type: 'week', days: [0, 1, 2, 3, 4, 5, 6], times: 3 }, area: '', created: '2026-03-04' },
  ];
  (st as { log: unknown }).log = { '2026-03-10': { w1: 1 } };
  await seed(page, st);
  await open(page);
  await go(page, 'Sunday reset');
  const row = (n: string) => page.locator('.hb').filter({ hasText: n });
  await expect(row('Swim')).toContainText('1 of 1');      // existed one day: at least 1, never more than 1
  await expect(row('Not yet')).toHaveCount(0);            // did not exist yet
  await expect(row('Yoga')).toContainText('0 of 3');      // existed all 7 days: the full target
});
