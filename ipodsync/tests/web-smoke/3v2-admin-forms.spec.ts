import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';

// 3v2 (22 Dec): the forms and picks no test pressed: a chart picked while another is still coming, the numbers and notes on Server admin, Alexa's skill ID.
const FM = Number(process.env.FM_PORT || 8197);
test.use({ actionTimeout: 10_000, viewport: { width: 1280, height: 900 } });
async function live(page: Page, path: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto(path); await ws; await page.waitForTimeout(800);
}

test('Charts: the one picked last is shown, though the one before it answers later', async ({ page }) => {
  // iTunes' lists, by its own numbers: Pop is 14 and slow here, Rock is 21
  const feed = (name: string) => JSON.stringify({ feed: { entry: [{ 'im:artist': { label: 'Chart Band' }, 'im:name': { label: name }, 'im:image': [] }] } });
  let popSent = false;
  const srv = http.createServer((q, r) => {
    const pop = q.url!.includes('genre=14'), rock = q.url!.includes('genre=21');
    setTimeout(() => { r.setHeader('content-type', 'application/json'); r.end(feed(pop ? 'Pop Song' : rock ? 'Rock Song' : 'Top Song')); if (pop) popSent = true; }, pop ? 3000 : 0);
  });
  await new Promise<void>((ok, no) => { srv.once('error', no); srv.listen(FM, '127.0.0.1', ok); });
  try {
    await signIn(page);
    await live(page, '/charts');
    await page.getByRole('tab', { name: 'Pop' }).click();
    await page.getByRole('tab', { name: 'Rock' }).click();
    const songs = page.locator('.chart-list b');
    await expect(songs).toHaveText(['Rock Song']);
    // one catalog (4l0, 25 Dec): a chart's song that is no file here plays at a press like any other
    await page.getByRole('button', { name: 'Play Rock Song' }).click();
    await expect(page.locator('.player .bar-text b')).toHaveText('Rock Song', { timeout: 20_000 });
    await expect.poll(() => popSent, { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(700);
    await expect(songs).toHaveText(['Rock Song']);
    await expect(page.getByRole('tab', { name: 'Rock' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Pop' }).click();   // the late one was not lost
    await expect(songs).toHaveText(['Pop Song']);
  } finally { srv.closeAllConnections(); await new Promise((ok) => srv.close(ok)); }
});

test('Server admin: numbers stay within their limits, and Saved goes once something is changed', async ({ page }) => {
  await signIn(page);
  await live(page, '/dashboard');
  const free = page.locator('#minfree'), was = await free.inputValue();
  await free.fill('-5'); await free.blur();
  await expect(free).toHaveValue('0');
  await free.fill('99999'); await free.blur();
  await expect(free).toHaveValue('2000');
  await free.fill(was); await free.blur();
  const charts = page.locator('#background input[role="switch"]'), on = await charts.isChecked();
  if (!on) await page.locator('#background .switch-row', { hasText: 'Daily charts' }).click();
  const per = page.locator('#perlist'), perWas = await per.inputValue();
  await per.fill('500'); await per.blur();
  await expect(per).toHaveValue('50');
  await per.fill('0'); await per.blur();
  await expect(per).toHaveValue('1');
  await per.fill(perWas); await per.blur();
  await live(page, '/dashboard');
  await expect(free).toHaveValue(was);
  await expect(per).toHaveValue(perWas);
  if (!on) await page.locator('#background .switch-row', { hasText: 'Daily charts' }).click();

  const open = page.locator('#opensources'), jam = page.locator('#jm'), jamWas = await jam.inputValue();
  await open.getByRole('button', { name: 'Save open sources' }).click();
  await expect(open.getByText(/^Saved\./)).toBeVisible();
  await jam.fill('another-id'); await jam.blur();
  await expect(open.getByText(/^Saved\./)).toHaveCount(0);   // (this one is not saved)
  await jam.fill(jamWas); await jam.blur();
});

test('Alexa: a typed skill ID outlives a switch, and Save says so', async ({ page }) => {
  await signIn(page);
  await live(page, '/settings');
  const alexa = page.locator('#alexa'), id = page.locator('#alexa-skill');
  await alexa.scrollIntoViewIfNeeded();
  const was = await id.inputValue(), row = alexa.locator('.switch-row', { hasText: 'Enable Alexa' });
  const on = await row.locator('input').isChecked();
  try {
    await id.fill('amzn1.ask.skill.test-1'); await id.blur();
    await row.click();
    await expect(row.locator('input')).toBeChecked({ checked: !on });
    await expect(id).toHaveValue('amzn1.ask.skill.test-1');
    await alexa.getByRole('button', { name: 'Save skill ID' }).click();
    await expect(alexa.getByText('Saved.')).toBeVisible();
    await live(page, '/settings');
    await expect(id).toHaveValue('amzn1.ask.skill.test-1');
  } finally {
    await id.fill(was); await id.blur();
    await alexa.getByRole('button', { name: 'Save skill ID' }).click();
    if (await row.locator('input').isChecked() !== on) await row.click();
  }
});
