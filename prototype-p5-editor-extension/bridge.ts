/* PROTOTYPE. Runs in the extension's isolated world: relays messages between
 * the page script (main world) and the side panel. Nothing else. */

import { FROM_PAGE, TO_PAGE, type PanelMessage } from './protocol';

window.addEventListener('message', (event) => {
  if (event.source !== window || event.data?.tag !== FROM_PAGE) return;
  // Fails harmlessly while the side panel is closed.
  chrome.runtime.sendMessage(event.data.msg).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg: PanelMessage) => {
  window.postMessage({ tag: TO_PAGE, msg }, location.origin);
});
