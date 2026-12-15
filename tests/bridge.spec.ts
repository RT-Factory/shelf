// Edges of the Shelf runtime and bridge (business rules §5, §5a). Dev only.
import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

// Reports what each call did, so one artefact checks many cases.
const PROBE = `<!doctype html><title>Probe</title>
<a id="js" href="javascript:void(0)">js</a> <a id="mail" href="mailto:a@b.example">mail</a> <a id="out" href="https://example.com/">out</a>
<button id="save">save</button><pre id="r">…</pre>
<script>
  const r = {};
  const show = () => (document.getElementById('r').textContent = JSON.stringify(r));
  window.open('https://example.com/no-click'); // no click: must not ask
  r.session = sessionStorage.getItem('s'); sessionStorage.setItem('s', 'x');
  (async () => {
    try { await window.storage.set('k'.repeat(201), 'v'); r.longKey = 'saved'; } catch (e) { r.longKey = e.message; }
    try { await window.storage.set('big', 'x'.repeat(1024 * 1024 + 1)); r.big = 'saved'; } catch (e) { r.big = e.message; }
    try { localStorage.setItem('huge', 'x'.repeat(300 * 1024)); r.lsHuge = 'kept in memory'; } catch (e) { r.lsHuge = e.message; }
    localStorage.removeItem('huge');
    await window.storage.set('a:1', '1'); await window.storage.set('a:2', '2'); await window.storage.set('b:1', '3');
    r.list = (await window.storage.list('a:')).keys.sort().join(',');
    r.del = (await window.storage.delete('a:1')).deleted;
    r.after = (await window.storage.list('a:')).keys.join(',');
    r.missing = await window.storage.get('nope');
    show();
  })();
  document.getElementById('save').onclick = async () => {
    try { await window.storage.set('tile', '1'); r.tileSave = 'saved'; } catch (e) { r.tileSave = e.message; }
    try { await window.claude.complete('x'); r.tileAi = 'answered'; } catch (e) { r.tileAi = e.message; }
    show();
  };
</script>`;

test('storage edges, sessionStorage resets, links only ask when clicked and only for web addresses', async ({ page }) => {
  await signIn(page);
  const id = await publish(page, { title: 'Probe', content: PROBE });
  const f = page.frameLocator('iframe.frame');
  const r = f.locator('#r');
  await expect(r).toContainText('"missing":null');
  expect(JSON.parse((await r.textContent())!)).toMatchObject({
    session: null,
    longKey: 'Keys are 1 to 200 characters.',
    big: 'This artefact has saved too much on this device.',
    lsHuge: 'kept in memory', // the stand-in keeps it for this visit; saving it is refused quietly
    list: 'a:1,a:2',
    del: true,
    after: 'a:2',
  });
  const dialog = page.getByRole('dialog', { name: 'You’re leaving Shelf' });
  await expect(dialog).toHaveCount(0); // window.open on load did not ask
  await f.locator('#js').click();
  await f.locator('#mail').click();
  await expect(dialog).toHaveCount(0); // only http(s) addresses ask
  await f.locator('#out').click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape'); // Esc means stay
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(r).toContainText('"session":null'); // sessionStorage lasts until reload only
  const saved = await page.evaluate((id) => localStorage.getItem('shelf:ls:' + id), id);
  expect(saved ?? '').not.toContain('huge');
});

test('gallery tiles can read but not save, open links or ask the AI', async ({ page }) => {
  await signIn(page);
  const id = await publish(page, { title: 'Tile probe', content: '<!doctype html><title>t</title><p>tile</p>' });
  await page.goto('/');
  const el = page.locator(`iframe[data-artefact="${id}"]`);
  await expect(el).toHaveAttribute('data-bridge', 'tile');
  const frame = (await (await el.elementHandle())!.contentFrame())!;
  await expect.poll(() => frame.evaluate(() => typeof (window as any).storage)).toBe('object');
  const r = await frame.evaluate(async () => {
    const w = window as any;
    const tryIt = (p: Promise<unknown>) => p.then((v) => ({ ok: v }), (e) => ({ error: e.message }));
    return {
      read: await tryIt(w.storage.get('x')),
      save: await tryIt(w.storage.set('x', '1')),
      ai: await tryIt(w.claude.complete('hi')),
      open: await tryIt(w.shelf.call('open', 'https://example.com/')),
    };
  });
  expect(r).toEqual({ read: { ok: null }, save: { error: 'Open the artefact to save.' }, ai: { error: 'Open the artefact to use its AI.' }, open: { ok: false } });
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('publish preview: storage in memory, links ask too', async ({ page }) => {
  await signIn(page);
  await page.goto('/publish');
  await page.getByLabel('Code', { exact: true }).fill(PROBE);
  const f = page.frameLocator('#preview');
  await expect(f.locator('#r')).toContainText('"list":"a:1,a:2"');
  await f.locator('#out').click();
  await expect(page.getByRole('dialog', { name: 'You’re leaving Shelf' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('preview')))).toEqual([]);
});
