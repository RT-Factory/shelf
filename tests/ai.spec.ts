import { test, expect } from '@playwright/test';
import { BASE, newUser, postJson, publish, signIn, sql } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link and AI_FAKE=1');

// Both ways Claude artefacts ask: window.claude.complete() and the Messages API (also streaming).
const CODE = `<!doctype html><title>Ask</title><button id="go">Ask</button><p id="a">…</p><p id="b">…</p><p id="c">…</p>
<script>
  const say = (id, t) => (document.getElementById(id).textContent = t);
  document.getElementById('go').onclick = async () => {
    window.claude.complete('hi there').then((t) => say('a', t), (e) => say('a', 'error:' + e.message));
    const api = (stream) => fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-x', max_tokens: 100, stream, messages: [{ role: 'user', content: [{ type: 'text', text: 'blocks' }] }] }) });
    const r = await api(false); const j = await r.json();
    say('b', r.ok ? j.content[0].text : 'error:' + j.error.message);
    const s = await (await api(true)).text();
    say('c', s.includes('"text":"echo: blocks"') && s.includes('message_stop') ? 'stream-ok' : 'stream-bad');
  };
</script>`;

test('artefacts can ask an AI through Shelf; the page says which AI; signed out must sign in', async ({ browser }) => {
  const me = await (await browser.newContext()).newPage();
  await signIn(me);
  const id = await publish(me, { title: 'Ask', content: CODE });
  const f = me.frameLocator('iframe.frame');
  await f.locator('#go').click();
  await expect(f.locator('#a')).toHaveText('echo: hi there');
  await expect(f.locator('#b')).toHaveText('echo: blocks');
  await expect(f.locator('#c')).toHaveText('stream-ok');
  await expect(me.getByRole('status').filter({ hasText: 'not from Claude or ChatGPT' })).toBeVisible();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/a/${id}`);
  const g = guest.frameLocator('iframe.frame');
  await g.locator('#go').click();
  await expect(g.locator('#a')).toHaveText('error:Sign in to use the AI in this artefact.');
  expect((await guest.request.post('/api/ai', { data: { artefact: id, messages: [{ role: 'user', content: 'x' }] } })).status()).toBe(401);
});

test('AI: daily limits, text only, length, JSON only, preview works', async ({ browser }) => {
  const me = await newUser(browser);
  const id = (await publish(me, { title: 'AI limits', content: '<!doctype html><p>x</p>' }))!;
  const ask = (data: object) => postJson(me, '/api/ai', { artefact: id, ...data });
  const hi = [{ role: 'user', content: 'hi' }];

  expect(await (await ask({ messages: hi })).json()).toEqual({ text: 'echo: hi', model: 'fake' });
  expect((await ask({ messages: [{ role: 'user', content: [{ type: 'image', source: {} }] }] })).status()).toBe(400);
  expect((await ask({ messages: [{ role: 'system', content: 'sneaky' }] })).status()).toBe(400);
  expect((await ask({ messages: [{ role: 'user', content: 'x'.repeat(16_001) }] })).status()).toBe(413);
  expect((await ask({ messages: [] })).status()).toBe(400);
  const text = await me.request.post(`${BASE}/api/ai`, { data: JSON.stringify({ artefact: id, messages: hi }), headers: { 'Content-Type': 'text/plain', Origin: BASE } });
  expect(text.status()).toBe(415);
  expect((await postJson(me, '/api/ai', { artefact: 'no-such-artefact', messages: hi })).status()).toBe(404);

  const userId = sql<{ id: string }>(`SELECT owner_id AS id FROM artefacts WHERE id = '${id}'`)[0].id;
  sql(`UPDATE ai_usage SET n = 30 WHERE key = 'u:${userId}'`);
  const mine = await ask({ messages: hi });
  expect(mine.status()).toBe(429);
  expect((await mine.json()).error).toMatch(/30 times today/);

  const other = await newUser(browser);
  sql(`INSERT INTO ai_usage (key, day, n) VALUES ('a:${id}', ${Math.floor(Date.now() / 86_400_000)}, 200) ON CONFLICT (key, day) DO UPDATE SET n = 200`);
  const art = await postJson(other, '/api/ai', { artefact: id, messages: hi });
  expect(art.status()).toBe(429);
  expect((await art.json()).error).toBe('This artefact used all its AI answers for today. Try again tomorrow.');

  // The Publish preview can ask too (counted against the maker).
  await other.goto('/publish');
  await other.getByLabel('Code', { exact: true }).fill(`<!doctype html><button id="go">go</button><p id="o">…</p><script>document.getElementById('go').onclick = () => window.claude.complete('preview?').then((t) => (document.getElementById('o').textContent = t));</script>`);
  await other.frameLocator('#preview').locator('#go').click();
  await expect(other.frameLocator('#preview').locator('#o')).toHaveText('echo: preview?');
  await expect(other.getByRole('status').filter({ hasText: 'not from Claude or ChatGPT' })).toBeVisible();
});
