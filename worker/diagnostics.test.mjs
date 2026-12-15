import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workerSource = await readFile(new URL('./index.js', import.meta.url), 'utf8');
const workerModuleUrl = `data:text/javascript;base64,${Buffer.from(workerSource).toString('base64')}`;
const { default: worker } = await import(workerModuleUrl);
const allowedOrigin = 'https://kledis-memphis.github.io';
const diagnosticUrl = 'https://worker.example/api/diagnostics/discord-connectivity';

test('diagnostic route is dispatched before the reviews fallback, while reviews and 404 routes remain intact', async () => {
  const previousFetch = globalThis.fetch;
  let outboundCalls = 0;
  globalThis.fetch = async () => {
    outboundCalls += 1;
    return { status: 204 };
  };

  try {
    const diagnostic = await worker.fetch(new Request(diagnosticUrl, {
      method: 'GET',
      headers: { Origin: allowedOrigin }
    }), {});
    assert.equal(diagnostic.status, 200, 'diagnostic path must not be intercepted by the reviews fallback 404');
    assert.deepEqual(await diagnostic.json(), { status: 204 });

    const reviewPreflight = await worker.fetch(new Request('https://worker.example/api/reviews', {
      method: 'OPTIONS',
      headers: { Origin: allowedOrigin }
    }), {});
    assert.equal(reviewPreflight.status, 204);

    const unknown = await worker.fetch(new Request('https://worker.example/not-a-route', {
      method: 'GET',
      headers: { Origin: allowedOrigin }
    }), {});
    assert.equal(unknown.status, 404);
    assert.equal(outboundCalls, 1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('connectivity diagnostic sends only a GET to the fixed Discord origin and returns its status', async () => {
  const previousFetch = globalThis.fetch;
  let observedUrl;
  let observedMethod;
  globalThis.fetch = async (url, options) => {
    observedUrl = String(url);
    observedMethod = options.method;
    return { status: 204 };
  };

  try {
    const response = await worker.fetch(new Request(diagnosticUrl, {
      method: 'GET',
      headers: { Origin: allowedOrigin }
    }), {});
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 204 });
    assert.equal(observedUrl, 'https://discord.com/');
    assert.equal(observedMethod, 'GET');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('connectivity diagnostic returns only a safe error type when fetch throws', async () => {
  const previousFetch = globalThis.fetch;
  const privateText = 'WEBHOOK_TOKEN customer review https://discord.com/api/webhooks/private';
  globalThis.fetch = async () => { throw new TypeError(privateText); };

  try {
    const response = await worker.fetch(new Request(diagnosticUrl, {
      method: 'GET',
      headers: { Origin: allowedOrigin }
    }), {});
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.deepEqual(body, { errorType: 'TypeError' });
    assert.equal(JSON.stringify(body).includes(privateText), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('connectivity diagnostic rejects non-GET requests without making an outbound request', async () => {
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => { fetchCalled = true; throw new Error('unexpected outbound call'); };

  try {
    const response = await worker.fetch(new Request(diagnosticUrl, {
      method: 'POST',
      headers: { Origin: allowedOrigin }
    }), {});
    assert.equal(response.status, 405);
    assert.deepEqual(await response.json(), { errorType: 'MethodNotAllowed' });
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('connectivity diagnostic returns only a safe error type for disallowed origins', async () => {
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => { fetchCalled = true; return { status: 200 }; };

  try {
    const response = await worker.fetch(new Request(diagnosticUrl, {
      method: 'GET',
      headers: { Origin: 'https://untrusted.example' }
    }), {});
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { errorType: 'Forbidden' });
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
