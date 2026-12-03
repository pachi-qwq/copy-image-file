import { HOST } from './core.js';
import { DEFAULT_SETTINGS, loadSettings, validateSettings } from './settings.js';

const extApi = globalThis.browser ?? globalThis.chrome;

const COPY = {
  zh: {
    pageTitle: 'Copy Image File · 设置',
    subtitle: '以原始图片文件复制到剪贴板，避免桌面应用粘贴膨胀',
    storageTitle: '下载与保留',
    storageDesc: '右键复制的图片会先保存到浏览器下载目录，再写入系统文件剪贴板。',
    dirLabel: '下载子目录',
    dirTag: '相对路径',
    downloadsRoot: 'Downloads',
    dirHint: '位于浏览器下载目录内，嵌套目录用 / 分隔，不支持绝对路径。地址无已知图片后缀时，由浏览器决定保存位置。',
    retentionLabel: '自动清理周期',
    presetForever: '永久保留',
    preset7d: '7 天',
    preset30d: '30 天',
    preset90d: '90 天',
    daysUnit: '天（0 为不清理）',
    retentionHint: '扩展启动与浏览器运行期间约每天清理一次。仅清理本扩展记录的下载，最近一次成功复制的文件始终保留。',
    saveBtn: '保存设置',
    resetBtn: '恢复默认',
    savedMsg: '已保存，对后续下载生效。',
    resetMsg: '已填入默认项，点击保存以生效。',
    helperCardTitle: '本地助手与缓存',
    helperCardDesc: '检测本地小工具是否已连接及版本号，并可一键清理缓存图片。',
    helperLabel: '本地助手',
    cacheLabel: '缓存文件',
    recheckBtn: '重新检测',
    cleanupNowBtn: '立即清理缓存',
    checkingHelper: '检测中…',
    helperConnected: (ver) => `已连接 · v${ver}`,
    helperMismatch: (helperVer, extVer) => `已连接 · v${helperVer}（与扩展 v${extVer} 不一致，建议重跑 Install.cmd）`,
    helperLegacy: '已连接（旧版助手，无法读取版本号，请重跑 Install.cmd 更新）',
    helperDisconnected: '未连接（请先运行 Install.cmd 安装本地助手）',
    cacheEmpty: '暂无缓存文件。',
    cacheOnlyLatest: '仅保留最近复制的 1 个文件，无需清理。',
    cacheCleanable: (total, cleanable) => `共 ${total} 个文件，可清理 ${cleanable} 个（始终保留最近 1 个）。`,
    cleanupRunning: '清理中…',
    cleanupDone: (removed) => (removed > 0 ? `已清理 ${removed} 个缓存文件。` : '没有可清理的缓存文件。'),
    cleanupPartial: (removed, failures) => `已清理 ${removed} 个，${failures} 个文件清理失败。`,
    cleanupFailed: '清理失败，请确认本地助手已连接。',
    recheckDone: '检测完成。',
    trackedCount: (n) => `已追踪 ${n} 个文件`,
    summaryForever: '当前：永久保留',
    summaryDays: (n) => `当前：保留 ${n} 天`,
    summaryInvalid: '请输入 0–3650 的整数',
    dirError: '请填写有效的相对子目录，例如 Copy Image File/images。',
    retentionError: '保留天数须为 0 至 3650 之间的整数。',
  },
  en: {
    pageTitle: 'Copy Image File · Settings',
    subtitle: 'Copy original image files to the clipboard without bitmap bloat',
    storageTitle: 'Storage & retention',
    storageDesc: 'Images are saved inside browser Downloads before being placed on the file clipboard.',
    dirLabel: 'Download subfolder',
    dirTag: 'Relative path',
    downloadsRoot: 'Downloads',
    dirHint: 'Relative to browser Downloads. Use / for nested folders. Absolute paths are not supported. URLs without a known image suffix use the browser’s default location.',
    retentionLabel: 'Auto-cleanup retention',
    presetForever: 'Keep forever',
    preset7d: '7 days',
    preset30d: '30 days',
    preset90d: '90 days',
    daysUnit: 'days (0 = forever)',
    retentionHint: 'Runs on startup and roughly once a day while the browser is open. Only removes downloads tracked by this extension, and always keeps the latest copied file.',
    saveBtn: 'Save settings',
    resetBtn: 'Reset defaults',
    savedMsg: 'Saved. Applies to future downloads.',
    resetMsg: 'Defaults filled in. Click Save to apply.',
    helperCardTitle: 'Helper & cache',
    helperCardDesc: 'Verify the local helper connection and version, or clear cached images now.',
    helperLabel: 'Local helper',
    cacheLabel: 'Cached files',
    recheckBtn: 'Recheck',
    cleanupNowBtn: 'Clean cache now',
    checkingHelper: 'Checking…',
    helperConnected: (ver) => `Connected · v${ver}`,
    helperMismatch: (helperVer, extVer) => `Connected · v${helperVer} (extension is v${extVer}; re-run Install.cmd to match)`,
    helperLegacy: 'Connected (older helper without version info; re-run Install.cmd to update)',
    helperDisconnected: 'Not connected (run Install.cmd to install the local helper)',
    cacheEmpty: 'No cached files yet.',
    cacheOnlyLatest: 'Only the latest copied file is kept; nothing to clean.',
    cacheCleanable: (total, cleanable) => `${total} file${total === 1 ? '' : 's'} tracked, ${cleanable} cleanable (latest is always kept).`,
    cleanupRunning: 'Cleaning…',
    cleanupDone: (removed) => (removed > 0 ? `Removed ${removed} cached file${removed === 1 ? '' : 's'}.` : 'No cached files to clean.'),
    cleanupPartial: (removed, failures) => `Removed ${removed}; ${failures} could not be removed.`,
    cleanupFailed: 'Cleanup failed. Make sure the local helper is connected.',
    recheckDone: 'Check completed.',
    trackedCount: (n) => `${n} tracked`,
    summaryForever: 'Current: keep forever',
    summaryDays: (n) => `Current: ${n} day${n === 1 ? '' : 's'}`,
    summaryInvalid: 'Enter a whole number 0–3650',
    dirError: 'Use a relative Downloads subfolder, for example Copy Image File/images.',
    retentionError: 'Retention must be a whole number from 0 to 3650.',
  },
};

const form = document.querySelector('#settings');
const directoryInput = document.querySelector('#directory');
const retentionInput = document.querySelector('#retention');
const previewValue = document.querySelector('#directory-preview-value');
const retentionSummary = document.querySelector('#retention-summary');
const dirErrorEl = document.querySelector('#directory-error');
const retentionErrorEl = document.querySelector('#retention-error');
const resultEl = document.querySelector('#result');
const resetBtn = document.querySelector('#reset-btn');
const versionBadge = document.querySelector('#version-badge');
const trackedBadge = document.querySelector('#tracked-badge');
const helperDot = document.querySelector('#helper-dot');
const helperStatusEl = document.querySelector('#helper-status');
const cacheDot = document.querySelector('#cache-dot');
const cacheStatusEl = document.querySelector('#cache-status');
const checkHelperBtn = document.querySelector('#check-helper-btn');
const cleanupNowBtn = document.querySelector('#cleanup-now-btn');
const helperResultEl = document.querySelector('#helper-result');
const langButtons = [...document.querySelectorAll('.lang-btn')];
const presetChips = [...document.querySelectorAll('.preset-chip')];

function detectLang() {
  const saved = (() => {
    try { return localStorage.getItem('cif_lang'); } catch { return null; }
  })();
  if (saved === 'zh' || saved === 'en') return saved;
  const ui = extApi.i18n?.getUILanguage?.() || navigator.language || 'en';
  return ui.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

const manifestVersion = extApi.runtime?.getManifest?.().version || '';
let lang = detectLang();
let resultTimer = 0;
let helperResultTimer = 0;
let lastHelperProbe = { state: 'idle', kind: 'checking', version: '' };

function t(key, ...args) {
  const entry = COPY[lang][key];
  return typeof entry === 'function' ? entry(...args) : entry;
}

function baseSemver(ver) {
  const match = String(ver || '').trim().replace(/^v/i, '').match(/^(\d+\.\d+\.\d+)/);
  return match ? match[1] : '';
}

function showResult(text, tone) {
  clearTimeout(resultTimer);
  resultEl.textContent = text;
  resultEl.dataset.tone = tone;
  if (tone === 'ok') {
    resultTimer = setTimeout(() => {
      resultEl.dataset.tone = 'idle';
    }, 4000);
  }
}

function showHelperResult(text, tone) {
  clearTimeout(helperResultTimer);
  helperResultEl.textContent = text;
  helperResultEl.dataset.tone = tone;
  if (tone === 'ok') {
    helperResultTimer = setTimeout(() => {
      helperResultEl.dataset.tone = 'idle';
    }, 4000);
  }
}

function renderHelperProbe() {
  helperDot.dataset.state = lastHelperProbe.state;
  switch (lastHelperProbe.kind) {
    case 'checking':
      helperStatusEl.textContent = t('checkingHelper');
      break;
    case 'ok':
      helperStatusEl.textContent = t('helperConnected', lastHelperProbe.version);
      break;
    case 'mismatch':
      helperStatusEl.textContent = t('helperMismatch', lastHelperProbe.version, manifestVersion);
      break;
    case 'legacy':
      helperStatusEl.textContent = t('helperLegacy');
      break;
    default:
      helperStatusEl.textContent = t('helperDisconnected');
      break;
  }
}

async function checkHelper(showToast = false) {
  checkHelperBtn.disabled = true;
  lastHelperProbe = { state: 'warn', kind: 'checking', version: '' };
  renderHelperProbe();
  try {
    const res = await extApi.runtime.sendNativeMessage(HOST, { action: 'ping' });
    if (res?.ok && res.version) {
      const helperBase = baseSemver(res.version);
      const extBase = baseSemver(manifestVersion);
      if (helperBase && extBase && helperBase !== extBase) {
        lastHelperProbe = { state: 'warn', kind: 'mismatch', version: res.version };
      } else {
        lastHelperProbe = { state: 'ok', kind: 'ok', version: res.version };
      }
    } else if (res && typeof res.error === 'string' && res.error.toLowerCase().includes('unsupported action')) {
      lastHelperProbe = { state: 'warn', kind: 'legacy', version: '' };
    } else if (res?.ok) {
      lastHelperProbe = { state: 'warn', kind: 'legacy', version: '' };
    } else {
      lastHelperProbe = { state: 'err', kind: 'disconnected', version: '' };
    }
  } catch {
    lastHelperProbe = { state: 'err', kind: 'disconnected', version: '' };
  } finally {
    renderHelperProbe();
    checkHelperBtn.disabled = false;
    if (showToast) {
      showHelperResult(t('recheckDone'), lastHelperProbe.state === 'err' ? 'err' : 'ok');
    }
  }
}

function syncPreviewAndValidation(showErrors = false) {
  const rawDir = directoryInput.value;
  previewValue.textContent = rawDir.trim() || '…';

  let dirValid = true;
  try {
    validateSettings({ downloadDirectory: rawDir, retentionDays: 0 });
  } catch {
    dirValid = false;
  }

  const parsedDays = retentionInput.value === '' ? NaN : Number(retentionInput.value);
  let daysValid = true;
  try {
    validateSettings({ downloadDirectory: DEFAULT_SETTINGS.downloadDirectory, retentionDays: parsedDays });
  } catch {
    daysValid = false;
  }

  for (const chip of presetChips) {
    const active = daysValid && Number(chip.dataset.days) === parsedDays;
    chip.setAttribute('aria-pressed', String(active));
  }

  if (!daysValid) {
    retentionSummary.textContent = t('summaryInvalid');
  } else if (parsedDays === 0) {
    retentionSummary.textContent = t('summaryForever');
  } else {
    retentionSummary.textContent = t('summaryDays', parsedDays);
  }

  if (showErrors || !dirValid) {
    directoryInput.setAttribute('aria-invalid', String(!dirValid));
    dirErrorEl.hidden = dirValid;
    dirErrorEl.textContent = dirValid ? '' : t('dirError');
  } else {
    directoryInput.removeAttribute('aria-invalid');
    dirErrorEl.hidden = true;
  }

  if (showErrors || !daysValid) {
    retentionInput.setAttribute('aria-invalid', String(!daysValid));
    retentionErrorEl.hidden = daysValid;
    retentionErrorEl.textContent = daysValid ? '' : t('retentionError');
  } else {
    retentionInput.removeAttribute('aria-invalid');
    retentionErrorEl.hidden = true;
  }

  return dirValid && daysValid;
}

function applyLanguage() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('pageTitle');
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const btn of langButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  }
  syncPreviewAndValidation(false);
  renderHelperProbe();
}

async function refreshCacheStatus() {
  const { managed = [], lastCopiedId, active } = await extApi.storage.local.get([
    'managed',
    'lastCopiedId',
    'active',
  ]);
  const list = Array.isArray(managed) ? managed : [];
  const total = list.length;
  const cleanable = list.filter((entry) => entry.id !== lastCopiedId && entry.id !== active?.id).length;

  trackedBadge.textContent = t('trackedCount', total);
  cleanupNowBtn.disabled = cleanable === 0;

  if (total === 0) {
    cacheDot.dataset.state = 'idle';
    cacheStatusEl.textContent = t('cacheEmpty');
  } else if (cleanable === 0) {
    cacheDot.dataset.state = 'ok';
    cacheStatusEl.textContent = t('cacheOnlyLatest');
  } else {
    cacheDot.dataset.state = 'ok';
    cacheStatusEl.textContent = t('cacheCleanable', total, cleanable);
  }
}

if (manifestVersion) {
  versionBadge.textContent = `v${manifestVersion}`;
  versionBadge.hidden = false;
}

for (const btn of langButtons) {
  btn.addEventListener('click', () => {
    lang = btn.dataset.lang;
    try { localStorage.setItem('cif_lang', lang); } catch {}
    applyLanguage();
    void refreshCacheStatus();
    extApi.runtime.sendMessage({ type: 'setLanguage', lang }).catch(() => {});
  });
}

for (const chip of presetChips) {
  chip.addEventListener('click', () => {
    retentionInput.value = chip.dataset.days;
    syncPreviewAndValidation(true);
    resultEl.dataset.tone = 'idle';
  });
}

directoryInput.addEventListener('input', () => {
  syncPreviewAndValidation(false);
  resultEl.dataset.tone = 'idle';
});

retentionInput.addEventListener('input', () => {
  syncPreviewAndValidation(false);
  resultEl.dataset.tone = 'idle';
});

resetBtn.addEventListener('click', () => {
  directoryInput.value = DEFAULT_SETTINGS.downloadDirectory;
  retentionInput.value = String(DEFAULT_SETTINGS.retentionDays);
  syncPreviewAndValidation(true);
  showResult(t('resetMsg'), 'ok');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!syncPreviewAndValidation(true)) {
    showResult(dirErrorEl.hidden ? t('retentionError') : t('dirError'), 'err');
    return;
  }
  try {
    const settings = validateSettings({
      downloadDirectory: directoryInput.value,
      retentionDays: Number(retentionInput.value),
    });
    await extApi.storage.local.set({ settings });
    showResult(t('savedMsg'), 'ok');
  } catch (error) {
    showResult(error.message, 'err');
  }
});

checkHelperBtn.addEventListener('click', () => {
  void checkHelper(true);
});

cleanupNowBtn.addEventListener('click', async () => {
  cleanupNowBtn.disabled = true;
  showHelperResult(t('cleanupRunning'), 'ok');
  try {
    const res = await extApi.runtime.sendMessage({ type: 'cleanupNow' });
    if (!res?.ok) {
      showHelperResult(res?.error || t('cleanupFailed'), 'err');
    } else if (res.failures > 0) {
      showHelperResult(t('cleanupPartial', res.removed || 0, res.failures), 'err');
    } else {
      showHelperResult(t('cleanupDone', res.removed || 0), 'ok');
    }
  } catch {
    showHelperResult(t('cleanupFailed'), 'err');
  } finally {
    await refreshCacheStatus();
  }
});

try {
  const { uiLang } = await extApi.storage.local.get('uiLang');
  if (uiLang === 'zh' || uiLang === 'en') {
    lang = uiLang;
  }
  const settings = await loadSettings(extApi.storage.local);
  directoryInput.value = settings.downloadDirectory;
  retentionInput.value = String(settings.retentionDays);
} catch (error) {
  showResult(error.message, 'err');
}

applyLanguage();
extApi.storage.onChanged.addListener(() => {
  void refreshCacheStatus();
});
await Promise.all([refreshCacheStatus(), checkHelper(false)]);
