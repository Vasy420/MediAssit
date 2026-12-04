import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiServiceHealthy } from '../src/services/aiClient.js';

function jsonResponse(status: number): Response {
  return new Response(JSON.stringify({ status: status === 200 ? 'ok' : 'starting' }), { status });
}

test('a short health check does not retry a cold-start error', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse(502);
  }) as typeof fetch;
  try {
    const up = await aiServiceHealthy(1500);
    assert.equal(up, false);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('a wake budget retries until the service answers', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse(calls < 3 ? 502 : 200);
  }) as typeof fetch;
  try {
    const started = Date.now();
    const up = await aiServiceHealthy(5000);
    assert.equal(up, true);
    assert.equal(calls, 3);
    assert.ok(Date.now() - started >= 1000);
  } finally {
    globalThis.fetch = original;
  }
});

test('a wake budget stops when the deadline passes', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return jsonResponse(502);
  }) as typeof fetch;
  try {
    const up = await aiServiceHealthy(2500);
    assert.equal(up, false);
    assert.ok(calls >= 2);
  } finally {
    globalThis.fetch = original;
  }
});
