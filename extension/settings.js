export const DEFAULT_SETTINGS = Object.freeze({ downloadDirectory: 'Copy Image File', retentionDays: 0 });

export function validateSettings(value = DEFAULT_SETTINGS) {
  const directory = value.downloadDirectory;
  if (typeof directory !== 'string' || !directory || directory.length > 180
    || directory.split('/').some(part => !part || part === '.' || part === '..'
      || /[<>:\\|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part)
      || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) {
    throw new Error('Use a relative Downloads subfolder, for example Copy Image File/images. 请填写下载目录下的子目录。');
  }
  if (!Number.isInteger(value.retentionDays) || value.retentionDays < 0 || value.retentionDays > 3650) {
    throw new Error('Retention must be 0–3650 whole days. 保留期限须为 0 至 3650 天的整数。');
  }
  return { downloadDirectory: directory, retentionDays: value.retentionDays };
}

export async function loadSettings(storage) {
  const { settings } = await storage.get('settings');
  return validateSettings(settings ?? DEFAULT_SETTINGS);
}
