import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { publish, publishFiles, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

test('SVG and Mermaid become pages; code view shows the source', async ({ page }) => {
  await signIn(page);
  const svg = await publish(page, { title: 'A circle', content: '<svg viewBox="0 0 10 10"><circle id="c" cx="5" cy="5" r="4"/></svg>' });
  await expect(page.getByText('SVG picture')).toBeVisible();
  await expect(page.frameLocator('iframe.frame').locator('#c')).toBeAttached();
  await page.goto(`/a/${svg}/code`);
  await expect(page.getByLabel('Code')).toHaveText('<svg viewBox="0 0 10 10"><circle id="c" cx="5" cy="5" r="4"/></svg>');

  await publish(page, { title: 'A flow', content: 'flowchart LR\n  Start --> Done' });
  await expect(page.getByText('Mermaid diagram')).toBeVisible();
  // Mermaid loads from jsDelivr and draws an SVG.
  await expect(page.frameLocator('iframe.frame').locator('svg').first()).toBeVisible({ timeout: 15_000 });
});

test('uploads: the file extension picks the type (.svg, .mmd, .jsx, .md)', async ({ page }, info) => {
  await signIn(page);
  const dir = info.outputPath('up');
  fs.mkdirSync(dir, { recursive: true });
  const cases: [string, string, string][] = [
    ['pic.svg', '<svg viewBox="0 0 2 2"><rect id="r" width="2" height="2"/></svg>', 'SVG picture'],
    ['flow.mmd', 'flowchart LR\n A --> B', 'Mermaid diagram'],
    ['App.jsx', "import React from 'react';\nexport default function App() { return <h2>Hi from JSX</h2>; }", 'React'],
    ['notes.md', '<svg>looks like svg but is a .md file</svg>', 'Markdown'],
  ];
  for (const [name, body, label] of cases) {
    fs.writeFileSync(path.join(dir, name), body);
    const id = await publishFiles(page, [path.join(dir, name)], name);
    expect(id, name).toBeTruthy();
    await expect(page.getByText(`Tool · ${label}`)).toBeVisible();
  }
  await expect(page.frameLocator('iframe.frame').getByText('looks like svg but is a .md file')).toBeVisible();
});

test('edit can change the type; the code view follows', async ({ page }) => {
  await signIn(page);
  const id = (await publish(page, { title: 'Shape shifter', content: '# was markdown' }))!;
  await page.goto(`/publish?edit=${id}`);
  await page.getByLabel('Code', { exact: true }).fill('<svg viewBox="0 0 1 1"><circle id="c" r="1"/></svg>');
  await page.getByLabel('Found:').selectOption('svg');
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Tool · SVG picture')).toBeVisible();
  await expect(page.frameLocator('iframe.frame').locator('#c')).toBeAttached();
  await page.goto(`/a/${id}/code`);
  await expect(page.getByLabel('Code')).toHaveText('<svg viewBox="0 0 1 1"><circle id="c" r="1"/></svg>');
});

test('React: preview works; TypeScript types are fine; errors are shown plainly', async ({ page }) => {
  await signIn(page);
  await page.goto('/publish');
  await page.getByLabel('Code', { exact: true }).fill(`import React, { useState } from 'react';
interface P { start?: number }
export default function App({ start = 2 }: P) { const [n] = useState<number>(start); return <h2>Preview {n}</h2>; }`);
  await expect(page.frameLocator('#preview').getByRole('heading', { name: 'Preview 2' })).toBeVisible({ timeout: 30_000 });

  await page.getByLabel('Code', { exact: true }).fill(`import React from 'react';\nexport default function App() { throw new Error('boom'); }`);
  await expect(page.frameLocator('#preview').getByText('This React artefact could not start.')).toBeVisible({ timeout: 30_000 });
  await expect(page.frameLocator('#preview').getByText('boom')).toBeVisible();

  await page.getByLabel('Code', { exact: true }).fill(`import React from 'react';\nexport default 42;`);
  await page.getByLabel('Found:').selectOption('react');
  await expect(page.frameLocator('#preview').getByText('The file needs "export default" with a component.')).toBeVisible({ timeout: 30_000 });

  await page.getByLabel('Code', { exact: true }).fill(`import React from 'react';\nexport default function App() { return <div>; }`);
  await expect(page.frameLocator('#preview').getByText('This React artefact could not start.')).toBeVisible({ timeout: 30_000 });
});
