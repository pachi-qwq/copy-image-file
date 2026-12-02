import test from 'node:test';
import assert from 'node:assert/strict';
import { createController, downloadName, HOST } from './core.js';

function mock() {
  const data = {};
  const files = new Map();
  const calls = [];
  const api = {
    storage: { local: {
      get: async (key) => ({ [key]: data[key] }),
      set: async (values) => Object.assign(data, values),
      remove: async (key) => { delete data[key]; },
    } },
    action: { setBadgeText: async () => {}, setTitle: async () => {} },
    downloads: {
      download: async (options) => { calls.push(['download', options]); return 1; },
      search: async ({ id }) => files.has(id) ? [files.get(id)] : [],
    },
    runtime: { sendNativeMessage: async (...args) => { calls.push(['native', ...args]); return { ok: true }; } },
  };
  return { api, data, files, calls };
}

test('Twitter format query keeps JPEG and rejects local URL schemes', () => {
  assert.equal(downloadName('https://pbs.twimg.com/media/abc?format=jpg&name=large', 'id'), 'Copy Image File/id.jpg');
  assert.equal(downloadName('https://example.com/image', 'id'), undefined);
  assert.throws(() => downloadName('file:///secret.png'));
});

test('completed download sends its actual file path, once, without reading image pixels', async () => {
  const m = mock();
  m.files.set(1, { state: 'complete', filename: 'C:\\Downloads\\photo.jpg', danger: 'safe' });
  const c = createController(m.api);
  await c.click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/a.jpg' });
  await c.changed({ id: 1 });
  assert.deepEqual(m.calls.filter(x => x[0] === 'native'), [['native', HOST, { path: 'C:\\Downloads\\photo.jpg' }]]);
  assert.equal(m.data.active, undefined);
});

test('worker restart recovers completed job and interrupted jobs cannot copy', async () => {
  const m = mock();
  m.data.active = { id: 4 };
  m.files.set(4, { state: 'complete', filename: '/tmp/a.png' });
  await createController(m.api).recover();
  assert.equal(m.calls.filter(x => x[0] === 'native').length, 1);
  m.data.active = { id: 5 };
  m.files.set(5, { state: 'interrupted' });
  await createController(m.api).recover();
  assert.equal(m.data.active, undefined);
  assert.match(m.data.lastStatus, /failed/);
});

test('second click cannot overtake an unfinished download', async () => {
  const m = mock();
  m.files.set(1, { state: 'in_progress' });
  const c = createController(m.api);
  await Promise.all([1, 2].map(() => c.click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/a.png' })));
  assert.equal(m.calls.filter(x => x[0] === 'download').length, 1);
  assert.equal(m.calls.filter(x => x[0] === 'native').length, 0);
});

test('native failure leaves actionable status and permits retry', async () => {
  const m = mock();
  m.files.set(1, { state: 'complete', filename: '/tmp/a.png' });
  m.api.runtime.sendNativeMessage = async () => { throw new Error('Native host not installed'); };
  await createController(m.api).click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/a.png' });
  assert.equal(m.data.active, undefined);
  assert.match(m.data.lastStatus, /not installed/);
});

test('unrelated completion and unsafe download never reach native host', async () => {
  const m = mock();
  m.data.active = { id: 1 };
  m.files.set(1, { state: 'complete', filename: '/tmp/a.png', danger: 'content' });
  const c = createController(m.api);
  await c.changed({ id: 2 });
  assert.deepEqual(m.data.active, { id: 1 });
  await c.changed({ id: 1 });
  assert.equal(m.calls.length, 0);
  assert.equal(m.data.active, undefined);
  assert.match(m.data.lastStatus, /not approved/);
});
