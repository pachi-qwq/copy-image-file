import { DEFAULT_SETTINGS, loadSettings, validateSettings } from './settings.js';

const COPY = {
  zh: {
    pageTitle: 'Copy Image File · 设置',
    subtitle: '以原始图片文件复制到剪贴板，避免桌面应用粘贴膨胀',
    storageTitle: '下载与保留',
    storageDesc: '右键复制的图片会先保存到 Chrome 下载目录，再写入系统文件剪贴板。',
    dirLabel: '下载子目录',
    dirTag: '相对路径',
    downloadsRoot: 'Downloads',
    dirHint: '位于 Chrome 下载目录内，嵌套目录用 / 分隔，不支持绝对路径。地址无已知图片后缀时，由 Chrome 决定保存位置。',
    retentionLabel: '自动清理周期',
    presetForever: '永久保留',
    preset7d: '7 天',
    preset30d: '30 天',
    preset90d: '90 天',
    daysUnit: '天（0 为不清理）',
    retentionHint: '扩展启动与 Chrome 运行期间约每天清理一次。仅清理本扩展记录的下载，最近一次成功复制的文件始终保留。',
    saveBtn: '保存设置',
    resetBtn: '恢复默认',
    savedMsg: '已保存，对后续下载生效。',
    resetMsg: '已填入默认项，点击保存以生效。',
    activityTitle: '运行状态',
    activityDesc: '记录最近一次复制与自动清理结果。',
    lastCopyLabel: '最近复制',
    cleanupLabel: '自动清理',
    noCopy: '尚未复制图片。',
    noCleanup: '尚未执行清理。',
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
    storageDesc: 'Images are saved inside Chrome Downloads before being placed on the file clipboard.',
    dirLabel: 'Download subfolder',
    dirTag: 'Relative path',
    downloadsRoot: 'Downloads',
    dirHint: 'Relative to Chrome Downloads. Use / for nested folders. Absolute paths are not supported. URLs without a known image suffix use Chrome’s default location.',
    retentionLabel: 'Auto-cleanup retention',
    presetForever: 'Keep forever',
    preset7d: '7 days',
    preset30d: '30 days',
    preset90d: '90 days',
    daysUnit: 'days (0 = forever)',
    retentionHint: 'Runs on startup and roughly once a day while Chrome is open. Only removes downloads tracked by this extension, and always keeps the latest copied file.',
    saveBtn: 'Save settings',
    resetBtn: 'Reset defaults',
    savedMsg: 'Saved. Applies to future downloads.',
    resetMsg: 'Defaults filled in. Click Save to apply.',
    activityTitle: 'Activity status',
    activityDesc: 'Latest clipboard copy and cleanup results.',
    lastCopyLabel: 'Last copy',
    cleanupLabel: 'Cleanup',
    noCopy: 'No image copied yet.',
    noCleanup: 'No cleanup run yet.',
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
const copyStatusEl = document.querySelector('#copy-status');
const cleanupStatusEl = document.querySelector('#cleanup-status');
const copyDot = document.querySelector('#copy-dot');
const cleanupDot = document.querySelector('#cleanup-dot');
const langButtons = [...document.querySelectorAll('.lang-btn')];
const presetChips = [...document.querySelectorAll('.preset-chip')];

function detectLang() {
  const saved = (() => {
    try { return localStorage.getItem('cif_lang'); } catch { return null; }
  })();
  if (saved === 'zh' || saved === 'en') return saved;
  const ui = chrome.i18n?.getUILanguage?.() || navigator.language || 'en';
  return ui.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

let lang = detectLang();
let resultTimer = 0;

function t(key, ...args) {
  const entry = COPY[lang][key];
  return typeof entry === 'function' ? entry(...args) : entry;
}

function classifyStatus(text) {
  if (!text) return 'idle';
  const lower = text.toLowerCase();
  if (lower.includes('could not') || lower.includes('failed') || lower.includes('not installed')
    || lower.includes('not approved') || lower.includes('error') || lower.includes('did not confirm')) {
    return 'err';
  }
  if (lower.includes('downloading') || lower.includes('running') || lower.includes('retry')) {
    return 'warn';
  }
  if (lower.includes('copied') || lower.includes('completed')) {
    return 'ok';
  }
  return 'idle';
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
}

async function refreshStatus() {
  const { lastStatus, cleanupStatus, managed = [] } = await chrome.storage.local.get([
    'lastStatus',
    'cleanupStatus',
    'managed',
  ]);
  copyStatusEl.textContent = lastStatus || t('noCopy');
  cleanupStatusEl.textContent = cleanupStatus || t('noCleanup');
  copyDot.dataset.state = classifyStatus(lastStatus);
  cleanupDot.dataset.state = classifyStatus(cleanupStatus);
  trackedBadge.textContent = t('trackedCount', Array.isArray(managed) ? managed.length : 0);
}

const manifestVersion = chrome.runtime?.getManifest?.().version;
if (manifestVersion) {
  versionBadge.textContent = `v${manifestVersion}`;
  versionBadge.hidden = false;
}

for (const btn of langButtons) {
  btn.addEventListener('click', () => {
    lang = btn.dataset.lang;
    try { localStorage.setItem('cif_lang', lang); } catch {}
    applyLanguage();
    void refreshStatus();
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
    await chrome.storage.local.set({ settings });
    showResult(t('savedMsg'), 'ok');
  } catch (error) {
    showResult(error.message, 'err');
  }
});

try {
  const settings = await loadSettings(chrome.storage.local);
  directoryInput.value = settings.downloadDirectory;
  retentionInput.value = String(settings.retentionDays);
} catch (error) {
  showResult(error.message, 'err');
}

applyLanguage();
chrome.storage.onChanged.addListener(() => {
  void refreshStatus();
});
await refreshStatus();
