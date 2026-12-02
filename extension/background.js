import { createController } from './core.js';

const controller = createController(chrome);
chrome.runtime.onInstalled.addListener(controller.install);
chrome.contextMenus.onClicked.addListener(controller.click);
chrome.downloads.onChanged.addListener(controller.changed);
chrome.action.onClicked.addListener(controller.inspect);
chrome.alarms.onAlarm.addListener(controller.alarm);
void controller.recover();
