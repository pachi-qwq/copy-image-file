import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createController, downloadName, HOST, menuTitleForLang } from './core.js';
import { DEFAULT_SETTINGS, validateSettings, loadSettings } from './settings.js';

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
    alarms: { get: async () => undefined, create: async () => {} },
    downloads: {
      download: async (options) => { calls.push(['download', options]); return 1; },
      search: async ({ id }) => files.has(id) ? [files.get(id)] : [],
      removeFile: async id => { calls.push(['removeFile', id]); files.get(id).exists = false; },
    },
    runtime: { id: 'test-extension', openOptionsPage: async () => { calls.push(['options']); },
      sendNativeMessage: async (...args) => { calls.push(['native', ...args]); return { ok: true }; } },
  };
  return { api, data, files, calls };
}

test('Twitter format query keeps JPEG and rejects local URL schemes', () => {
  assert.equal(downloadName('https://pbs.twimg.com/media/abc?format=jpg&name=large', 'id'), 'Copy Image File/id.jpg');
  assert.equal(downloadName('https://example.com/image', 'id'), undefined);
  assert.throws(() => downloadName('file:///secret.png'));
});

test('settings default to no deletion and reject absolute or unsafe directories and invalid days', async () => {
  const m = mock();
  assert.deepEqual(await loadSettings(m.api.storage.local), DEFAULT_SETTINGS);
  assert.deepEqual(validateSettings({ downloadDirectory: 'Pictures/shared', retentionDays: 7 }),
    { downloadDirectory: 'Pictures/shared', retentionDays: 7 });
  for (const downloadDirectory of ['', '/tmp', 'C:/images', '../images', 'a/../b', 'a//b', 'a\\b', 'nul', 'COM1.png', 'a ', 'a.', 'a\u0000']) {
    assert.throws(() => validateSettings({ downloadDirectory, retentionDays: 0 }));
  }
  for (const retentionDays of [-1, 0.5, NaN, '7', 3651]) {
    assert.throws(() => validateSettings({ downloadDirectory: 'Pictures', retentionDays }));
  }
  m.data.settings = { downloadDirectory: 'Pictures/shared', retentionDays: 30 };
  await createController(m.api).click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/photo.jpg' });
  assert.match(m.calls.find(call => call[0] === 'download')[1].filename, /^Pictures\/shared\/.+\.jpg$/);
});

function seedManaged(m, id, changes = {}) {
  const item = { id, state: 'complete', filename: `/downloads/owned/${id}.jpg`,
    startTime: '2020-01-01T00:00:00.000Z', exists: true, byExtensionId: m.api.runtime.id, ...changes };
  m.files.set(id, item);
  const entry = { id, filename: item.filename, startTime: item.startTime, createdAt: Date.now() - 10 * 86400000 };
  m.data.managed = [...(m.data.managed || []), entry];
  return entry;
}

test('cleanup is opt-in and deletes only expired owned files while preserving latest clipboard and pending files', async () => {
  const m = mock();
  seedManaged(m, 1);
  seedManaged(m, 2);
  seedManaged(m, 3);
  const c = createController(m.api);
  await c.cleanup();
  assert.equal(m.calls.length, 0);
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 7 };
  m.data.lastCopiedId = 2;
  m.data.active = { id: 3 };
  seedManaged(m, 4).createdAt = Date.now();
  m.files.set(99, { state: 'complete', filename: '/downloads/unrelated.jpg', exists: true });
  await c.cleanup();
  assert.deepEqual(m.calls, [['removeFile', 1]]);
  assert.deepEqual(m.data.managed.map(entry => entry.id), [2, 3, 4]);
  assert.equal(m.files.get(99).exists, true);
});

test('cleanup rejects moved files, foreign downloads, and reused history IDs', async () => {
  const m = mock();
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 1 };
  seedManaged(m, 1);
  m.files.get(1).filename = '/elsewhere/personal.jpg';
  seedManaged(m, 2);
  m.files.get(2).byExtensionId = 'another-extension';
  seedManaged(m, 3);
  m.files.get(3).startTime = '2026-01-01T00:00:00.000Z';
  await createController(m.api).cleanup();
  assert.equal(m.calls.length, 0);
  assert.equal(m.data.managed.length, 3);
});

test('cleanup failure retains ledger for retry and missing files only drop their record', async () => {
  const m = mock();
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 1 };
  seedManaged(m, 1);
  seedManaged(m, 2, { exists: false });
  const remove = m.api.downloads.removeFile;
  m.api.downloads.removeFile = async () => { throw new Error('locked'); };
  const c = createController(m.api);
  await c.cleanup();
  assert.deepEqual(m.data.managed.map(entry => entry.id), [1]);
  assert.match(m.data.cleanupStatus, /retry/);
  m.api.downloads.removeFile = remove;
  await c.cleanup();
  assert.deepEqual(m.calls, [['removeFile', 1]]);
  assert.deepEqual(m.data.managed, []);
});

test('native failure protects previous copied file and tracks the new download for later cleanup', async () => {
  const m = mock();
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 1 };
  seedManaged(m, 2);
  m.data.lastCopiedId = 2;
  m.files.set(1, { id: 1, state: 'complete', filename: '/downloads/new.jpg', startTime: '2026-01-01', byExtensionId: m.api.runtime.id });
  m.api.runtime.sendNativeMessage = async () => { throw new Error('host missing'); };
  const c = createController(m.api);
  await c.click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/new.jpg' });
  assert.equal(m.data.lastCopiedId, 2);
  assert.deepEqual(m.data.managed.map(entry => entry.id), [2, 1]);
  await c.cleanup();
  assert.equal(m.calls.filter(call => call[0] === 'removeFile').length, 0);
});

test('cleanup alarm and startup recover use saved policy and toolbar opens settings', async () => {
  const m = mock();
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 1 };
  seedManaged(m, 1);
  const c = createController(m.api);
  await c.alarm({ name: 'another-alarm' });
  assert.equal(m.calls.length, 0);
  await c.recover();
  assert.deepEqual(m.calls, [['removeFile', 1]]);
  seedManaged(m, 2);
  await c.alarm({ name: 'copy-image-file-cleanup' });
  await c.inspect();
  assert.deepEqual(m.calls, [['removeFile', 1], ['removeFile', 2], ['options']]);
});

test('worker recovery does not postpone an existing daily alarm', async () => {
  const m = mock();
  let creates = 0;
  m.api.alarms.get = async () => ({ name: 'copy-image-file-cleanup' });
  m.api.alarms.create = async () => { creates++; };
  await createController(m.api).recover();
  assert.equal(creates, 0);
});

test('reused download ID replaces stale ledger identity after a new copy', async () => {
  const m = mock();
  seedManaged(m, 1);
  m.files.get(1).startTime = '2026-12-03T00:00:00Z';
  await createController(m.api).click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/new.jpg' });
  assert.equal(m.data.managed.length, 1);
  assert.equal(m.data.managed[0].startTime, '2026-12-03T00:00:00Z');
});

test('completed download sends its actual file path, once, without reading image pixels', async () => {
  const m = mock();
  m.files.set(1, { state: 'complete', filename: 'C:\\Downloads\\photo.jpg', danger: 'safe' });
  const c = createController(m.api);
  await c.click({ menuItemId: 'copy-image-file', srcUrl: 'https://example.com/a.jpg' });
  await c.changed({ id: 1 });
  assert.deepEqual(
    m.calls.filter(x => x[0] === 'native' && x[2].path),
    [['native', HOST, { path: 'C:\\Downloads\\photo.jpg' }]],
  );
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
  assert.equal(m.calls.filter(x => x[0] === 'native' && x[2].path).length, 0);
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


test('Tier 0 instant reuse copies existing file by URL without downloading', async () => {
  const m = mock();
  m.data.managed = [{
    id: 'native:1',
    kind: 'native',
    filename: 'C:\\Downloads\\Copy Image File\\cached.jpg',
    url: 'https://pbs.twimg.com/media/abc?format=jpg&name=large',
    directory: 'Copy Image File',
    createdAt: Date.now(),
  }];
  const c = createController(m.api);
  await c.click({ menuItemId: 'copy-image-file', srcUrl: 'https://pbs.twimg.com/media/abc?format=jpg&name=large' });
  assert.equal(m.calls.filter(x => x[0] === 'download').length, 0);
  assert.deepEqual(m.calls, [['native', HOST, { path: 'C:\\Downloads\\Copy Image File\\cached.jpg' }]]);
  assert.equal(m.data.lastCopiedId, 'native:1');
  assert.match(m.data.lastStatus, /instant reuse/);
});

test('Tier 1 page cache capture sends raw bytes directly to Go save and bypasses Chrome downloads', async () => {
  const m = mock();
  m.api.scripting = {
    executeScript: async (opts) => {
      m.calls.push(['executeScript', opts.target, opts.args]);
      return [{ result: { ok: true, base64: 'AAAA', mimeType: 'image/jpeg' } }];
    },
  };
  m.api.runtime.sendNativeMessage = async (host, payload) => {
    m.calls.push(['native', host, payload]);
    if (payload.action === 'save') {
      return { ok: true, path: 'C:\\Downloads\\Copy Image File\\fast.jpg', mode: 'cache' };
    }
    return { ok: false };
  };
  const c = createController(m.api);
  await c.click(
    { menuItemId: 'copy-image-file', srcUrl: 'https://pbs.twimg.com/media/xyz?format=jpg&name=orig', frameId: 0 },
    { id: 7, url: 'https://x.com/home' },
  );
  assert.equal(m.calls.filter(x => x[0] === 'download').length, 0);
  assert.equal(m.calls.filter(x => x[0] === 'executeScript').length, 1);
  const saveCall = m.calls.find(x => x[0] === 'native' && x[2].action === 'save');
  assert.equal(saveCall[2].data, 'AAAA');
  assert.equal(saveCall[2].ext, 'jpg');
  assert.equal(m.data.managed.length, 1);
  assert.equal(m.data.managed[0].kind, 'native');
  assert.match(m.data.lastStatus, /instant cache/);
});

test('Tier 2 Go IDM download handles CORS-blocked images without Chrome downloads', async () => {
  const m = mock();
  m.api.scripting = {
    executeScript: async () => [{ result: { ok: false, reason: 'TypeError' } }],
  };
  m.api.runtime.sendNativeMessage = async (host, payload) => {
    m.calls.push(['native', host, payload]);
    if (payload.action === 'download') {
      return { ok: true, path: 'C:\\Downloads\\Copy Image File\\idm.png', mode: 'idm', chunks: 8 };
    }
    return { ok: false };
  };
  const c = createController(m.api);
  await c.click(
    { menuItemId: 'copy-image-file', srcUrl: 'https://cdn.example.com/big.png', pageUrl: 'https://example.com/post' },
    { id: 3, url: 'https://example.com/post' },
  );
  assert.equal(m.calls.filter(x => x[0] === 'download').length, 0);
  const dlCall = m.calls.find(x => x[0] === 'native' && x[2].action === 'download');
  assert.equal(dlCall[2].url, 'https://cdn.example.com/big.png');
  assert.equal(dlCall[2].referer, 'https://example.com/post');
  assert.match(m.data.lastStatus, /8-thread/);
});

test('cleanup deletes expired native-managed files via host delete action and protects latest copied', async () => {
  const m = mock();
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 7 };
  m.data.lastCopiedId = 'native:keep';
  m.data.managed = [
    { id: 'native:old', kind: 'native', filename: 'C:\\Downloads\\Copy Image File\\old.jpg', directory: 'Copy Image File', createdAt: Date.now() - 10 * 86400000 },
    { id: 'native:keep', kind: 'native', filename: 'C:\\Downloads\\Copy Image File\\keep.jpg', directory: 'Copy Image File', createdAt: Date.now() - 10 * 86400000 },
  ];
  const c = createController(m.api);
  await c.cleanup();
  assert.deepEqual(m.calls, [['native', HOST, {
    action: 'delete',
    path: 'C:\\Downloads\\Copy Image File\\old.jpg',
    directory: 'Copy Image File',
  }]]);
  assert.deepEqual(m.data.managed.map(x => x.id), ['native:keep']);
});

test('context menu uses single language based on Chrome UI or saved preference', async () => {
  const m = mock();
  const menus = [];
  m.api.i18n = { getUILanguage: () => 'zh-CN' };
  m.api.contextMenus = {
    removeAll: async () => { menus.length = 0; },
    create: (item) => { menus.push(item); },
    update: async (id, patch) => {
      const target = menus.find(item => item.id === id);
      if (!target) throw new Error('missing');
      Object.assign(target, patch);
    },
  };
  assert.equal(menuTitleForLang('', { i18n: { getUILanguage: () => 'en-US' } }), 'Copy image file');
  const c = createController(m.api);
  await c.install();
  assert.equal(menus[0].title, '复制图片文件');
  await c.setLanguage('en');
  assert.equal(m.data.uiLang, 'en');
  assert.equal(menus[0].title, 'Copy image file');
  await c.setLanguage('zh');
  assert.equal(menus[0].title, '复制图片文件');
});

test('cleanupNow removes all non-latest tracked files even when retentionDays is 0', async () => {
  const m = mock();
  m.data.settings = { ...DEFAULT_SETTINGS, retentionDays: 0 };
  m.data.lastCopiedId = 'native:latest';
  m.data.managed = [
    { id: 'native:old', kind: 'native', filename: 'C:\\Downloads\\Copy Image File\\old.jpg', directory: 'Copy Image File', createdAt: Date.now() },
    { id: 'native:latest', kind: 'native', filename: 'C:\\Downloads\\Copy Image File\\latest.jpg', directory: 'Copy Image File', createdAt: Date.now() },
  ];
  const summary = await createController(m.api).cleanupNow();
  assert.equal(summary.removed, 1);
  assert.equal(summary.failures, 0);
  assert.equal(summary.remaining, 1);
  assert.deepEqual(m.data.managed.map(x => x.id), ['native:latest']);
});

test('Chrome and Firefox manifests stay synchronized with valid Gecko settings', () => {
  const chromeManifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
  const firefoxManifest = JSON.parse(readFileSync(new URL('./manifest.firefox.json', import.meta.url), 'utf8'));
  assert.equal(firefoxManifest.manifest_version, 3);
  assert.equal(firefoxManifest.version, chromeManifest.version);
  assert.deepEqual(firefoxManifest.permissions, chromeManifest.permissions);
  assert.deepEqual(firefoxManifest.icons, chromeManifest.icons);
  assert.deepEqual(firefoxManifest.action, chromeManifest.action);
  for (const iconPath of Object.values({ ...chromeManifest.icons, ...chromeManifest.action?.default_icon })) {
    assert.equal(existsSync(new URL(`./${iconPath}`, import.meta.url)), true, `missing icon ${iconPath}`);
  }
  assert.equal(firefoxManifest.key, undefined);
  assert.deepEqual(firefoxManifest.background, { scripts: ['background.js'], type: 'module' });
  assert.equal(firefoxManifest.browser_specific_settings?.gecko?.id, 'copy-image-file@pachi.ink');
  assert.deepEqual(firefoxManifest.browser_specific_settings?.gecko?.data_collection_permissions, {
    required: ['none'],
  });
});
