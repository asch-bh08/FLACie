import { test, expect } from '@playwright/test';

// owner, 19 Dec (3a2, from a launch checklist: "…"): a FLACie link pasted into a chat shows its name, a line about it and the
// logo, from tags in the page's head that link previews read (before any sign-in)
test('a shared link has a preview: name, description and the logo', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toMatch(/<meta property="og:title" content="FLACie"/);
  expect(html).toMatch(/<meta property="og:description" content="[^"]{20,}"/);
  expect(html).toMatch(/<meta name="description" content="[^"]{20,}"/);
  const img = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
  expect(img).toBeTruthy();
  expect((await request.get(img!)).status()).toBe(200);
});
