import { loadSettings, validateSettings } from './settings.js';

const directory = document.querySelector('#directory');
const retention = document.querySelector('#retention');
const result = document.querySelector('#result');

try {
  const settings = await loadSettings(chrome.storage.local);
  directory.value = settings.downloadDirectory;
  retention.value = settings.retentionDays;
} catch (error) {
  result.textContent = error.message;
}

document.querySelector('#settings').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const settings = validateSettings({ downloadDirectory: directory.value, retentionDays: Number(retention.value) });
    await chrome.storage.local.set({ settings });
    result.textContent = 'Saved. Applies to future downloads. 已保存，对后续下载生效。';
  } catch (error) {
    result.textContent = error.message;
  }
});

async function refreshStatus() {
  const { lastStatus, cleanupStatus } = await chrome.storage.local.get(['lastStatus', 'cleanupStatus']);
  document.querySelector('#copy-status').textContent = lastStatus || 'No copy yet. 尚未复制。';
  document.querySelector('#cleanup-status').textContent = cleanupStatus || 'No cleanup yet. 尚未清理。';
}
chrome.storage.onChanged.addListener(refreshStatus);
await refreshStatus();
