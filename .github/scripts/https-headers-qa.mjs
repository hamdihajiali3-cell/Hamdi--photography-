import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../worker.js';

for (const host of ['hamdiphoto.com.tr', 'www.hamdiphoto.com.tr']) {
  test(host + ' redirects HTTP and applies short HSTS to HTTPS only', async () => {
    for (const [method, path] of [['GET', '/tr/?lang=tr'], ['POST', '/api/order/send?mode=typed']]) {
      const response = await worker.fetch(new Request('http://' + host + path, { method }), {});
      assert.equal(response.status, 308);
      assert.equal(response.headers.get('Location'), 'https://' + host + path);
      assert.equal(response.headers.get('Strict-Transport-Security'), null);
    }

    const env = { ASSETS: { fetch: async () => new Response('asset', { headers: { ETag: '"test"' } }) } };
    const asset = await worker.fetch(new Request('https://' + host + '/tr/'), env);
    assert.equal(await asset.text(), 'asset');
    assert.equal(asset.headers.get('ETag'), '"test"');
    assert.equal(asset.headers.get('Strict-Transport-Security'), 'max-age=300');

    const health = await worker.fetch(new Request('https://' + host + '/api/health'), {});
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('Strict-Transport-Security'), 'max-age=300');
    assert.equal(health.headers.get('Cache-Control'), 'no-store');
  });
}

test('the Worker alias remains available with the existing asset response', async () => {
  const original = new Response('alias');
  const actual = await worker.fetch(new Request('https://hamdi--photography.hamdihajiali3.workers.dev/hamdi-ai/assistant'), {
    ASSETS: { fetch: async () => original },
  });
  assert.equal(actual, original);
});
