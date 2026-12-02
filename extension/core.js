export const HOST = 'ink.pachi.copy_image_file';
const MENU = 'copy-image-file';
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp']);

export function downloadName(source, nonce = crypto.randomUUID()) {
  const url = new URL(source);
  if (!['https:', 'http:'].includes(url.protocol)) {
    throw new Error('Only HTTP(S) images are supported. Save this image manually.');
  }
  const extension = url.searchParams.get('format')?.toLowerCase()
    || url.pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  // Let Chrome use the response filename when the URL has no image suffix.
  return IMAGE_EXTENSIONS.has(extension) ? `Copy Image File/${nonce}.${extension}` : undefined;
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
      const response = await api.runtime.sendNativeMessage(HOST, { path: item.filename });
      if (!response?.ok) throw new Error(response?.error || 'Native host did not confirm clipboard copy.');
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
      const filename = downloadName(info.srcUrl);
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
      const { active } = await api.storage.local.get('active');
      if (active) await finish(active.id);
    }),
    inspect: () => run(async () => {
      const { lastStatus } = await api.storage.local.get('lastStatus');
      await api.action.setTitle({ title: `Copy Image File: ${lastStatus || 'Right-click an image to copy its file.'}` });
    }),
  };
}
