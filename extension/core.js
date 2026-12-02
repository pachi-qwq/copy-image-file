import { loadSettings } from './settings.js';
export const HOST = 'ink.pachi.copy_image_file';
export const CLEANUP_ALARM = 'copy-image-file-cleanup';
const MENU = 'copy-image-file';
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp']);

export function downloadName(source, nonce = crypto.randomUUID(), directory = 'Copy Image File') {
  const url = new URL(source);
  if (!['https:', 'http:'].includes(url.protocol)) {
    throw new Error('Only HTTP(S) images are supported. Save this image manually.');
  }
  const extension = url.searchParams.get('format')?.toLowerCase()
    || url.pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  // Let Chrome use the response filename when the URL has no image suffix.
  return IMAGE_EXTENSIONS.has(extension) ? `${directory}/${nonce}.${extension}` : undefined;
}

// The persisted active download is the sole owner of the next clipboard write.
// A promise queue serializes events within each worker lifetime.
export function createController(api) {
  let queue = Promise.resolve();
  const run = (task) => {
    queue = queue.then(task).catch(async (error) => {
      await status('ERR', error.message || String(error));
    });
    return queue;
  };
  async function status(badge, message) {
    await api.storage.local.set({ lastStatus: message });
    await api.action.setBadgeText({ text: badge });
    await api.action.setTitle({ title: `Copy Image File: ${message}` });
  }
  async function cleanup() {
    const settings = await loadSettings(api.storage.local);
    if (!settings.retentionDays) return;
    const { managed = [] } = await api.storage.local.get('managed');
    const { lastCopiedId } = await api.storage.local.get('lastCopiedId');
    const { active } = await api.storage.local.get('active');
    const remaining = [];
    let failures = 0;
    for (const entry of managed) {
      if (entry.id === lastCopiedId || entry.id === active?.id
        || !Number.isFinite(entry.createdAt)
        || Date.now() - entry.createdAt < settings.retentionDays * 86400000) {
        remaining.push(entry);
        continue;
      }
      try {
        const [item] = await api.downloads.search({ id: entry.id });
        if (!item || item.exists === false) continue;
        if (item.filename !== entry.filename || item.startTime !== entry.startTime
          || !entry.startTime || item.byExtensionId !== api.runtime.id
          || item.state !== 'complete') {
          remaining.push(entry);
          continue;
        }
        await api.downloads.removeFile(entry.id);
      } catch {
        failures++;
        remaining.push(entry);
      }
    }
    await api.storage.local.set({ managed: remaining, cleanupStatus: failures
      ? `Could not remove ${failures} expired file(s). Will retry. 部分过期文件清理失败，将重试。`
      : 'Cleanup completed. 清理完成。' });
  }
  async function finish(id) {
    const { active } = await api.storage.local.get('active');
    if (!active || active.id !== id) return;
    const [item] = await api.downloads.search({ id });
    if (!item || item.state === 'interrupted') {
      await api.storage.local.remove('active');
      throw new Error('Download failed or was removed. Try again.');
    }
    if (item.state !== 'complete') return;
    if (item.danger && !['safe', 'accepted', 'allowlistedByPolicy', 'deepScannedSafe'].includes(item.danger)) {
      await api.storage.local.remove('active');
      throw new Error('Chrome has not approved this download. Check Downloads.');
    }
    try {
      const { managed = [] } = await api.storage.local.get('managed');
      if (!managed.some(entry => entry.id === id && entry.startTime === item.startTime && entry.filename === item.filename)) {
        await api.storage.local.set({ managed: [...managed.filter(entry => entry.id !== id), {
          id, filename: item.filename, startTime: item.startTime, createdAt: Date.now(),
        }] });
      }
      const response = await api.runtime.sendNativeMessage(HOST, { path: item.filename });
      if (!response?.ok) throw new Error(response?.error || 'Native host did not confirm clipboard copy.');
      await api.storage.local.set({ lastCopiedId: id });
      await status('OK', 'File copied. Paste into your desktop app.');
    } finally {
      await api.storage.local.remove('active');
    }
  }
  return {
    install: () => run(async () => {
      await api.contextMenus.removeAll();
      api.contextMenus.create({ id: MENU, title: 'Copy image file / 复制图片文件', contexts: ['image'] });
    }),
    click: (info) => run(async () => {
      if (info.menuItemId !== MENU) return;
      const { active } = await api.storage.local.get('active');
      if (active) {
        await finish(active.id);
        const state = await api.storage.local.get('active');
        if (state.active) {
          await status('…', 'A download is running. Wait, or cancel it in Chrome Downloads.');
          return;
        }
      }
      const settings = await loadSettings(api.storage.local);
      const filename = downloadName(info.srcUrl, crypto.randomUUID(), settings.downloadDirectory);
      await status('…', 'Downloading original file…');
      const options = { url: info.srcUrl, saveAs: false, conflictAction: 'uniquify' };
      if (filename) options.filename = filename;
      const id = await api.downloads.download(options);
      await api.storage.local.set({ active: { id } });
      // Handles completion before the active ID was persisted.
      await finish(id);
    }),
    changed: (delta) => run(() => finish(delta.id)),
    recover: () => run(async () => {
      if (!await api.alarms.get(CLEANUP_ALARM)) {
        await api.alarms.create(CLEANUP_ALARM, { periodInMinutes: 1440 });
      }
      const { active } = await api.storage.local.get('active');
      if (active) await finish(active.id);
      await cleanup();
    }),
    cleanup: () => run(cleanup),
    alarm: (alarm) => alarm.name === CLEANUP_ALARM ? run(cleanup) : Promise.resolve(),
    inspect: () => run(async () => {
      await api.runtime.openOptionsPage();
    }),
  };
}
