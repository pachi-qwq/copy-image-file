import { createController } from './core.js';

const extApi = globalThis.browser ?? globalThis.chrome;
const controller = createController(extApi);
extApi.runtime.onInstalled.addListener(controller.install);
extApi.contextMenus.onClicked.addListener(controller.click);
extApi.downloads.onChanged.addListener(controller.changed);
extApi.action.onClicked.addListener(controller.inspect);
extApi.alarms.onAlarm.addListener(controller.alarm);
extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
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
