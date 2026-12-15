import { test, expect } from '@playwright/test';
import { publish, signIn } from './helpers';

test.skip(!!process.env.SITE_URL, 'Needs the dev sign-in link');

// The kind of file Claude makes: hooks, an icon package, shadcn/ui and Tailwind classes.
const APP = `import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

type Props = {};
export default function Counter(_: Props) {
  const [n, setN] = useState<number>(0);
  return (
    <Card className="m-4">
      <CardHeader><CardTitle>Count {n}</CardTitle></CardHeader>
      <CardContent><Button onClick={() => setN(n + 1)}><Plus size={16} /> Add one</Button></CardContent>
    </Card>
  );
}`;

test('React artefact: compiles, runs hooks, loads packages and shadcn stand-ins', async ({ page }) => {
  await signIn(page);
  await publish(page, { title: 'React counter', content: APP });
  await expect(page.getByText('Tool · React')).toBeVisible();
  const f = page.frameLocator('iframe.frame');
  await expect(f.getByRole('heading', { name: 'Count 0' })).toBeVisible({ timeout: 30_000 });
  await f.getByRole('button', { name: 'Add one' }).click();
  await expect(f.getByRole('heading', { name: 'Count 1' })).toBeVisible();
  await expect(f.locator('svg.lucide')).toBeVisible();
});

test('React artefact with a missing part says so plainly', async ({ page }) => {
  await signIn(page);
  await publish(page, { title: 'Needs dialog', content: `import React from 'react';\nimport { Dialog } from '@/components/ui/dialog';\nexport default function A() { return <Dialog />; }` });
  await expect(page.frameLocator('iframe.frame').getByText('Shelf does not have these yet: @/components/ui/dialog')).toBeVisible({ timeout: 30_000 });
});
