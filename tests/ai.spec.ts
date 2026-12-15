import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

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
