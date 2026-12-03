import { createController } from './core.js';

const controller = createController(chrome);
chrome.runtime.onInstalled.addListener(controller.install);
chrome.contextMenus.onClicked.addListener(controller.click);
chrome.downloads.onChanged.addListener(controller.changed);
chrome.action.onClicked.addListener(controller.inspect);
chrome.alarms.onAlarm.addListener(controller.alarm);
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'cleanupNow') {
    controller.cleanupNow().then(
      (summary) => sendResponse({ ok: true, ...summary }),
      (error) => sendResponse({ ok: false, error: error?.message || String(error) }),
    );
    return true;
  }
  if (message?.type === 'setLanguage') {
    controller.setLanguage(message.lang).then(
      () => sendResponse({ ok: true }),
      (error) => sendResponse({ ok: false, error: error?.message || String(error) }),
    );
    return true;
  }
  return false;
});
void controller.recover();
