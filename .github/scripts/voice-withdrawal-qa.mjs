import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { AutomaticVoice } from '../../hamdi-ai/automatic-voice.mjs';

const key = 'hamdi-voice-consent-v3';
const origin = 'https://hamdi--photography.hamdihajiali3.workers.dev';
const root = process.cwd();
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

test('withdrawal invalidates remembered consent even if storage removal fails', async () => {
  let prompts = 0;
  let starts = 0;
  const voice = new AutomaticVoice({
    storage: () => ({ getItem: () => 'adult-and-audio', removeItem() { throw Error('blocked'); } }),
    canStart: () => true, showConsent: () => prompts++, start: () => starts++,
  });
  assert.equal(await voice.request(), true);
  voice.revoke();
  assert.equal(voice.request(), false);
  assert.equal(voice.accept(true, false), false);
  assert.equal(await voice.accept(true, true), true);
  assert.deepEqual([prompts, starts], [1, 2]);
});

async function mockSite(page) {
  const calls = [];
  const api = {
    '/api/status': { configured: true },
    '/api/order/status': { enabled: true, voice: true, channels: { email: true } },
    '/api/order/session': { token: 'test-booking-session' },
    '/api/live-token': { queued: true, ticket: 'test-ticket', position: 1 },
    '/api/live-release': { ok: true },
  };
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/test-host') return route.fulfill({ contentType: 'text/html', body: '<iframe allow="microphone" style="width:100%;height:95vh;border:0"></iframe>' });
    if (url.pathname.startsWith('/api/')) {
      calls.push(url.pathname);
      return api[url.pathname] ? route.fulfill({ json: api[url.pathname] }) : route.fulfill({ status: 404 });
    }
    const path = resolve(root, '.' + url.pathname);
    if (!path.startsWith(root + sep)) return route.abort();
    const body = await readFile(path).catch(() => null);
    return body ? route.fulfill({ body, contentType: mime[extname(path)] }) : route.fulfill({ status: 404 });
  });
  await page.addInitScript(() => {
    const capture = { requests: 0, tracks: [] };
    window.capture = capture;
    navigator.mediaDevices.getUserMedia = () => {
      capture.requests++;
      return new Promise(resolve => {
        capture.grant = () => {
          const context = new AudioContext();
          const stream = context.createMediaStreamDestination().stream;
          const [track] = stream.getTracks();
          capture.tracks.push(track);
          const stop = track.stop.bind(track);
          track.stop = () => { stop(); void context.close(); };
          resolve(stream);
        };
      });
    };
  });
  await page.goto(origin + '/test-host');
  return calls;
}

async function openEmbedded(page, file, options) {
  const query = new URLSearchParams({ embed: '1', parentOrigin: origin, ...options });
  await page.locator('iframe').evaluate((el, url) => { el.src = url; }, '/hamdi-ai/' + file + '?' + query);
  return page.frameLocator('iframe');
}

test('standalone Nur closes an open Gemini socket and stops capture on withdrawal', { timeout: 25000 }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await mockSite(page);
    await page.route('**/api/live-token', route => route.fulfill({
      json: { token: 'auth_tokens/fake', version: 'v1alpha', model: 'models/fake', ticket: 'test-ticket', maxSeconds: 120 },
    }));
    let socketClosed;
    const closed = new Promise(resolve => { socketClosed = resolve; });
    await page.routeWebSocket('wss://generativelanguage.googleapis.com/**', socket => {
      socket.onClose(socketClosed);
      socket.onMessage(message => {
        const request = JSON.parse(message);
        if (request.setup) socket.send(JSON.stringify({ setupComplete: {} }));
        if (request.clientContent) socket.send(JSON.stringify({ serverContent: { turnComplete: true } }));
      });
    });
    await page.goto(origin + '/hamdi-ai/index.html?lang=tr');
    await page.locator('#open-voice').click();
    assert.match(await page.locator('[data-t="providerNotice"]').textContent(), /hamdihajiali76@gmail\.com/);
    assert.match(await page.locator('[data-t="formPrivacy"]').textContent(), /Gizlilikle ilgili iletişim/);
    await page.locator('#adult-check').check();
    await page.locator('#voice-check').check();
    await page.locator('#confirm-voice').click();
    await page.evaluate(() => window.capture.grant());
    await page.locator('html[data-voice-state="listening"]').waitFor();
    await page.getByRole('button', { name: 'Ses iznini geri çek' }).click();
    await closed;
    assert.deepEqual(await page.evaluate(() => window.capture.tracks.map(track => track.readyState)), ['ended']);
    await page.locator('#open-voice').click();
    assert.equal(await page.locator('#voice-check').isChecked(), false);
  } finally { await browser.close(); }
});

test('Arabic floating Nur releases its queued session and requires fresh consent', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 667 } });
    await mockSite(page);
    const frame = await openEmbedded(page, 'assistant.html', { lang: 'ar', autoStart: '1' });
    await frame.locator('#voice-dialog[open] [data-t="providerNotice"]')
      .filter({ hasText: 'للتواصل بشأن الخصوصية' }).waitFor();
    await frame.locator('#adult-check').check();
    await frame.locator('#voice-check').check();
    await frame.locator('#confirm-voice').click();
    const body = frame.locator('body');
    assert.equal(await body.evaluate((_, key) => sessionStorage.getItem(key), key), 'adult-and-audio');
    await body.evaluate(() => window.capture.grant());
    await frame.locator('html[data-voice-state="queued"]').waitFor();
    const released = page.waitForResponse(r => r.url().endsWith('/api/live-release'));
    await frame.getByRole('button', { name: 'سحب الموافقة الصوتية' }).click();
    await released;
    assert.equal(await body.evaluate((_, key) => sessionStorage.getItem(key), key), null);
    assert.deepEqual(await body.evaluate(() => window.capture.tracks.map(track => track.readyState)), ['ended']);
    assert.match(await frame.locator('#voice-status').textContent(), /سُحبت/);
    await frame.locator('#orb-scene').press('Enter');
    await frame.locator('#voice-dialog[open]').waitFor();
    assert.equal(await frame.locator('#voice-check').isChecked(), false);
    assert.equal(await body.evaluate(() => window.capture.requests), 1);
  } finally { await browser.close(); }
});

test('Turkish inline booking stops late permission and preserves the typed draft', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const calls = await mockSite(page);
    const frame = await openEmbedded(page, 'booking.html', { lang: 'tr', presentation: 'inline', bookingService: 'portrait' });
    const body = frame.locator('body');
    const notice = frame.locator('#order-data-notice');
    await notice.waitFor();
    assert.match(await notice.textContent(), /e-posta uygulamanızda açılır.*gönderene kadar iletilmez/i);
    assert.match(await notice.textContent(), /hamdihajiali76@gmail\.com/);
    assert.equal(await body.evaluate(() => window.capture.requests), 0);
    await frame.locator('#order-form [name="name"]').fill('Test Draft');
    await body.evaluate((_, key) => sessionStorage.setItem(key, 'adult-and-audio'), key);
    assert.equal(await frame.locator('#order-voice-consent').isChecked(), false);
    await frame.locator('#order-start').click();
    assert.equal(await body.evaluate(() => window.capture.requests), 0);
    assert.equal(await frame.locator('#order-form [name="name"]').inputValue(), 'Test Draft');
    await frame.locator('#order-voice-consent').check();
    await frame.locator('#order-start').click();
    await frame.getByRole('button', { name: 'Ses iznini geri çek' }).click();
    await body.evaluate(() => window.capture.grant());
    assert.deepEqual(await body.evaluate(() => window.capture.tracks.map(track => track.readyState)), ['ended']);
    assert.equal(await body.evaluate((_, key) => sessionStorage.getItem(key), key), null);
    assert.equal(await frame.locator('#order-form [name="name"]').inputValue(), 'Test Draft');
    assert.match(await frame.locator('#order-status').textContent(), /geri çekildi/);
    assert(!calls.includes('/api/order/session'));
    assert(!calls.includes('/api/order/transcribe'));
    assert(!calls.includes('/api/order/send'));
    assert.equal(await frame.locator('#order-voice-consent').isChecked(), false);
    await frame.locator('#order-start').click();
    assert.equal(await body.evaluate(() => window.capture.requests), 1);
    await frame.locator('#order-voice-consent').check();
    await frame.locator('#order-start').click();
    assert.equal(await body.evaluate(() => window.capture.requests), 2);
  } finally { await browser.close(); }
});
