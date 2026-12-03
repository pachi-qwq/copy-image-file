import { loadSettings } from './settings.js';
export const HOST = 'ink.pachi.copy_image_file';
export const CLEANUP_ALARM = 'copy-image-file-cleanup';
const MENU = 'copy-image-file';
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'tif', 'tiff']);
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/tiff': 'tif',
};

export function menuTitleForLang(lang, api) {
  if (lang === 'zh') return '复制图片文件';
  if (lang === 'en') return 'Copy image file';
  const ui = api?.i18n?.getUILanguage?.() || '';
  return ui.toLowerCase().startsWith('zh') ? '复制图片文件' : 'Copy image file';
}

export function inferExtension(source, mimeType = '') {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[cleanMime]) return MIME_TO_EXT[cleanMime];
  try {
    const url = new URL(source);
    const ext = url.searchParams.get('format')?.toLowerCase()
      || url.pathname.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
    if (ext && IMAGE_EXTENSIONS.has(ext)) return ext;
  } catch {
    // ignore invalid URL here; downloadName validates scheme
  }
  return '';
}

export function downloadName(source, nonce = crypto.randomUUID(), directory = 'Copy Image File') {
  const url = new URL(source);
  if (!['https:', 'http:'].includes(url.protocol)) {
    throw new Error('Only HTTP(S) images are supported. Save this image manually.');
  }
  const extension = inferExtension(source);
  // Let Chrome use the response filename when the URL has no image suffix.
  return extension ? `${directory}/${nonce}.${extension}` : undefined;
}

// Executed inside the active tab/frame to grab already-cached image bytes without re-downloading.
export async function capturePageImage(srcUrl, maxBytes = 25 * 1024 * 1024) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const resp = await fetch(srcUrl, {
      cache: 'force-cache',
      credentials: 'include',
      signal: controller.signal,
    });
    if (!resp.ok) return { ok: false, reason: `http_${resp.status}` };
    const mimeType = resp.headers.get('content-type') || '';
    if (mimeType && !mimeType.toLowerCase().startsWith('image/') && !mimeType.toLowerCase().startsWith('application/octet-stream')) {
      return { ok: false, reason: 'not_image' };
    }
    const buf = await resp.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > maxBytes) {
      return { ok: false, reason: 'size_out_of_range' };
    }
    const bytes = new Uint8Array(buf);
    const parts = [];
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
    }
    return { ok: true, base64: btoa(parts.join('')), mimeType };
  } catch (error) {
    return { ok: false, reason: error?.name || 'fetch_failed' };
  } finally {
    clearTimeout(timer);
  }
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
  async function recordNativeManaged(path, url, directory) {
    const id = `native:${crypto.randomUUID()}`;
    const { managed = [] } = await api.storage.local.get('managed');
    await api.storage.local.set({
      managed: [...managed.filter(entry => entry.filename !== path), {
        id,
        kind: 'native',
        filename: path,
        url,
        directory,
        createdAt: Date.now(),
      }],
      lastCopiedId: id,
    });
    return id;
  }
  async function cleanup(options = {}) {
    const force = Boolean(options?.force);
    const settings = await loadSettings(api.storage.local);
    if (!force && !settings.retentionDays) {
      return { removed: 0, failures: 0, remaining: 0 };
    }
    const { managed = [] } = await api.storage.local.get('managed');
    const { lastCopiedId } = await api.storage.local.get('lastCopiedId');
    const { active } = await api.storage.local.get('active');
    const remaining = [];
    let removed = 0;
    let failures = 0;
    for (const entry of managed) {
      if (entry.id === lastCopiedId || entry.id === active?.id) {
        remaining.push(entry);
        continue;
      }
      if (!force && (!Number.isFinite(entry.createdAt)
        || Date.now() - entry.createdAt < settings.retentionDays * 86400000)) {
        remaining.push(entry);
        continue;
      }
      if (entry.kind === 'native') {
        try {
          const res = await api.runtime.sendNativeMessage(HOST, {
            action: 'delete',
            path: entry.filename,
            directory: entry.directory || settings.downloadDirectory,
          });
          if (!res?.ok) throw new Error(res?.error || 'delete failed');
          removed++;
        } catch {
          failures++;
          remaining.push(entry);
        }
        continue;
      }
      try {
        const [item] = await api.downloads.search({ id: entry.id });
        if (!item || item.exists === false) {
          removed++;
          continue;
        }
        if (item.filename !== entry.filename || item.startTime !== entry.startTime
          || !entry.startTime || item.byExtensionId !== api.runtime.id
          || item.state !== 'complete') {
          remaining.push(entry);
          continue;
        }
        await api.downloads.removeFile(entry.id);
        removed++;
      } catch {
        failures++;
        remaining.push(entry);
      }
    }
    await api.storage.local.set({ managed: remaining, cleanupStatus: failures
      ? `Could not remove ${failures} expired file(s). Will retry. 部分过期文件清理失败，将重试。`
      : 'Cleanup completed. 清理完成。' });
    return { removed, failures, remaining: remaining.length };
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
      throw new Error('The browser has not approved this download. Check Downloads.');
    }
    try {
      const { managed = [] } = await api.storage.local.get('managed');
      if (!managed.some(entry => entry.id === id && entry.startTime === item.startTime && entry.filename === item.filename)) {
        await api.storage.local.set({ managed: [...managed.filter(entry => entry.id !== id), {
          id, filename: item.filename, startTime: item.startTime, url: active.url || item.url, createdAt: Date.now(),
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
  async function tryReuseByUrl(srcUrl) {
    const { managed = [] } = await api.storage.local.get('managed');
    for (let i = managed.length - 1; i >= 0; i--) {
      const entry = managed[i];
      if (entry.url !== srcUrl || !entry.filename) continue;
      const res = await api.runtime.sendNativeMessage(HOST, { path: entry.filename });
      if (res?.ok) {
        await api.storage.local.set({ lastCopiedId: entry.id });
        await status('OK', 'File copied (instant reuse). 已秒复用到剪贴板。');
        return true;
      }
      return false;
    }
    return false;
  }
  async function tryPageCacheSave(info, tab, settings) {
    if (!api.scripting?.executeScript || !Number.isInteger(tab?.id) || tab.id < 0) {
      return false;
    }
    try {
      const target = Number.isInteger(info.frameId)
        ? { tabId: tab.id, frameIds: [info.frameId] }
        : { tabId: tab.id };
      const results = await api.scripting.executeScript({
        target,
        func: capturePageImage,
        args: [info.srcUrl],
      });
      const captured = results?.[0]?.result;
      if (!captured?.ok || !captured.base64) return false;
      const res = await api.runtime.sendNativeMessage(HOST, {
        action: 'save',
        data: captured.base64,
        directory: settings.downloadDirectory,
        ext: inferExtension(info.srcUrl, captured.mimeType),
      });
      if (!res?.ok || !res.path) return false;
      await recordNativeManaged(res.path, info.srcUrl, settings.downloadDirectory);
      await status('OK', 'File copied (instant cache). 缓存秒切完成。');
      return true;
    } catch {
      return false;
    }
  }
  async function tryNativeDownload(info, tab, settings) {
    try {
      const res = await api.runtime.sendNativeMessage(HOST, {
        action: 'download',
        url: info.srcUrl,
        referer: info.pageUrl || tab?.url || '',
        directory: settings.downloadDirectory,
        ext: inferExtension(info.srcUrl),
      });
      if (!res?.ok || !res.path) return false;
      await recordNativeManaged(res.path, info.srcUrl, settings.downloadDirectory);
      const label = res.mode === 'idm'
        ? `File copied (${res.chunks || 4}-thread). 多线程下载并已复制。`
        : 'File copied (direct). 直连下载并已复制。';
      await status('OK', label);
      return true;
    } catch {
      return false;
    }
  }
  async function syncMenu(overrideLang) {
    if (!api.contextMenus) return;
    let lang = overrideLang;
    if (lang !== 'zh' && lang !== 'en') {
      const stored = await api.storage.local.get('uiLang');
      lang = stored?.uiLang;
    }
    const title = menuTitleForLang(lang, api);
    if (api.contextMenus.update) {
      try {
        await api.contextMenus.update(MENU, { title });
        return;
      } catch {
        // Fall through to recreate menu when not yet registered.
      }
    }
    await api.contextMenus.removeAll();
    api.contextMenus.create({ id: MENU, title, contexts: ['image'] });
  }
  return {
    install: () => run(async () => {
      const stored = await api.storage.local.get('uiLang');
      await api.contextMenus.removeAll();
      api.contextMenus.create({ id: MENU, title: menuTitleForLang(stored?.uiLang, api), contexts: ['image'] });
    }),
    setLanguage: (lang) => run(async () => {
      const normalized = lang === 'zh' || lang === 'en' ? lang : '';
      if (normalized) {
        await api.storage.local.set({ uiLang: normalized });
      } else {
        await api.storage.local.remove('uiLang');
      }
      await syncMenu(normalized);
    }),
    click: (info, tab) => run(async () => {
      if (info.menuItemId !== MENU) return;
      const { active } = await api.storage.local.get('active');
      if (active) {
        await finish(active.id);
        const state = await api.storage.local.get('active');
        if (state.active) {
          await status('…', 'A download is running. Wait, or cancel it in browser Downloads.');
          return;
        }
      }
      const settings = await loadSettings(api.storage.local);
      const filename = downloadName(info.srcUrl, crypto.randomUUID(), settings.downloadDirectory);
      await status('…', 'Copying image file…');

      // Tier 0: Instant reuse if the same URL was already downloaded and still exists.
      try {
        if (await tryReuseByUrl(info.srcUrl)) return;
      } catch {
        // Native host unavailable; fall through so the standard flow surfaces the error.
      }

      // Tier 1: Grab already-cached bytes from the active page and hand directly to Go host.
      if (await tryPageCacheSave(info, tab, settings)) return;

      // Tier 2: IDM-style multi-connection download in Go host (bypasses Chrome download manager).
      if (await tryNativeDownload(info, tab, settings)) return;

      // Tier 3: Fallback to Chrome downloads (handles auth cookies / Cloudflare clearance).
      await status('…', 'Downloading original file…');
      const options = { url: info.srcUrl, saveAs: false, conflictAction: 'uniquify' };
      if (filename) options.filename = filename;
      const id = await api.downloads.download(options);
      await api.storage.local.set({ active: { id, url: info.srcUrl } });
      // Handles completion before the active ID was persisted.
      await finish(id);
    }),
    changed: (delta) => run(() => finish(delta.id)),
    recover: () => run(async () => {
      if (!await api.alarms.get(CLEANUP_ALARM)) {
        await api.alarms.create(CLEANUP_ALARM, { periodInMinutes: 1440 });
      }
      await syncMenu();
      const { active } = await api.storage.local.get('active');
      if (active) await finish(active.id);
      await cleanup();
    }),
    cleanup: () => run(() => cleanup()),
    cleanupNow: () => run(() => cleanup({ force: true })),
    alarm: (alarm) => alarm.name === CLEANUP_ALARM ? run(cleanup) : Promise.resolve(),
    inspect: () => run(async () => {
      await api.runtime.openOptionsPage();
    }),
  };
}
