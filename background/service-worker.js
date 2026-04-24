// Service worker for onclick2prompt.
// Responsibilities:
//  - Route "send to AI" messages to the correct platform URL.
//  - Persist "save" messages into IndexedDB via lib/storage.js.
//  - Mirror actions via context menu + keyboard commands.

import {
  putPrompt,
  putThumb,
  getPrompt,
  getSettings,
  setSettings,
} from "../lib/storage.js";
import { newId, thumbIdFor } from "../lib/id.js";
import { countWords, deriveTitle } from "../lib/markdown.js";
import {
  PLATFORMS,
  isPlatform,
  platformLabel,
  platformUrl,
} from "../lib/platforms.js";
import { ACT } from "../lib/messages.js";

// Decode a "data:image/png;base64,...." URL into a Blob.
function dataUrlToBlob(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const m = /^data:([^;,]+)(;base64)?,(.*)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  const isB64 = !!m[2];
  const body = m[3];
  try {
    if (isB64) {
      const bin = atob(body);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      return new Blob([buf], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  } catch {
    return null;
  }
}

// ---- Core helpers -------------------------------------------------------

async function savePrompt({ text, sourceUrl, sourceTitle, thumb }) {
  const now = Date.now();
  const id = newId("p");
  let thumbId = null;

  if (thumb && thumb.dataUrl) {
    const blob = dataUrlToBlob(thumb.dataUrl);
    if (blob) {
      thumbId = thumbIdFor(id);
      try {
        await putThumb({
          id: thumbId,
          blob,
          w: thumb.w || 0,
          h: thumb.h || 0,
          bytes: blob.size,
        });
      } catch (e) {
        console.warn("thumb persist failed", e);
        thumbId = null;
      }
    }
  }

  const prompt = {
    id,
    title: deriveTitle(text),
    body: text,
    sourceUrl: sourceUrl || "",
    sourceTitle: sourceTitle || "",
    tags: [],
    createdAt: now,
    updatedAt: now,
    sentTo: [],
    thumbId,
    wordCount: countWords(text),
  };
  await putPrompt(prompt);
  return prompt;
}

function openPlatform(platform, text) {
  const url = platformUrl(platform, text);
  if (!url) return;
  chrome.tabs.create({ url });
  // Remember as last used, so "Resend to last" has something to target.
  setSettings({ lastPlatform: platform }).catch(() => {});
  refreshContextMenus().catch(() => {});
}

async function resolvePlatform(p) {
  if (isPlatform(p)) return p;
  if (p === "default" || !p) {
    const s = await getSettings();
    return isPlatform(s.defaultPlatform) ? s.defaultPlatform : "claude";
  }
  return "claude";
}

async function markSent(promptId, platform) {
  try {
    const p = await getPrompt(promptId);
    if (!p) return;
    p.sentTo = [...(p.sentTo || []), { platform, at: Date.now() }];
    p.updatedAt = Date.now();
    await putPrompt(p);
  } catch (e) {
    console.warn("markSent failed", e);
  }
}

function openLibrary() {
  chrome.tabs.create({ url: chrome.runtime.getURL("ui/library.html") });
}

// ---- Message handler ----------------------------------------------------

const HANDLERS = {
  async [ACT.SEND](msg) {
    const platform = await resolvePlatform(msg.platform);
    openPlatform(platform, msg.text || "");
    const settings = await getSettings();
    if (settings.saveOnSend) {
      const p = await savePrompt(msg);
      await markSent(p.id, platform);
    }
    return { ok: true, sentTo: platform };
  },

  async [ACT.SAVE](msg) {
    const p = await savePrompt(msg);
    let sentTo = null;
    if (msg.alsoSend) {
      const platform = await resolvePlatform(msg.alsoSend);
      openPlatform(platform, msg.text || "");
      await markSent(p.id, platform);
      sentTo = platform;
    }
    return { ok: true, id: p.id, sentTo };
  },

  async [ACT.SEND_PROMPT](msg) {
    const p = await getPrompt(msg.id);
    if (!p) return { ok: false, error: "not found" };
    const platform = await resolvePlatform(msg.platform);
    openPlatform(platform, p.body || "");
    await markSent(p.id, platform);
    return { ok: true, sentTo: platform };
  },

  async [ACT.OPEN_LIBRARY]() {
    openLibrary();
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (!msg || !msg.action) return sendResponse({ ok: false, error: "no action" });
      const handler = HANDLERS[msg.action];
      if (!handler) return sendResponse({ ok: false, error: "unknown action" });
      sendResponse(await handler(msg));
    } catch (e) {
      console.error("o2p SW error", e);
      sendResponse({ ok: false, error: String(e && e.message || e) });
    }
  })();
  return true; // async
});

// ---- Context menus ------------------------------------------------------

async function refreshContextMenus() {
  const s = await getSettings();
  const def = platformLabel(s.defaultPlatform, "Claude");

  const items = [
    ...Object.keys(PLATFORMS).map((id) => ({
      id: `o2p-${id}`,
      title: `Send to ${PLATFORMS[id].label}`,
      contexts: ["selection"],
    })),
    { id: "o2p-sep1", type: "separator", contexts: ["selection"] },
    { id: "o2p-save",      title: "Save to onclick2prompt library", contexts: ["selection"] },
    { id: "o2p-save-send", title: `Save & send to ${def}`,          contexts: ["selection"] },
    { id: "o2p-sep2", type: "separator", contexts: ["selection"] },
    { id: "o2p-library", title: "Open onclick2prompt library", contexts: ["all"] },
  ];

  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      for (const opts of items) chrome.contextMenus.create(opts);
      resolve();
    });
  });
}

chrome.runtime.onInstalled.addListener(() => { refreshContextMenus(); });
chrome.runtime.onStartup?.addListener(() => { refreshContextMenus(); });

// Re-render the menu when defaultPlatform changes.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.settings) return;
  const oldP = changes.settings.oldValue?.defaultPlatform;
  const newP = changes.settings.newValue?.defaultPlatform;
  if (oldP !== newP) refreshContextMenus();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = info.menuItemId;

  if (id === "o2p-library") { openLibrary(); return; }

  const text = info.selectionText || "";
  if (!text) return;
  const sourceUrl = (tab && tab.url) || info.pageUrl || "";
  const sourceTitle = (tab && tab.title) || "";

  if (id === "o2p-save") {
    await savePrompt({ text, sourceUrl, sourceTitle });
    notify(tab?.id, "Saved to library");
    return;
  }
  if (id === "o2p-save-send") {
    const p = await savePrompt({ text, sourceUrl, sourceTitle });
    const platform = await resolvePlatform("default");
    openPlatform(platform, text);
    await markSent(p.id, platform);
    notify(tab?.id, `Saved · sent to ${platformLabel(platform)}`);
    return;
  }

  // id looks like "o2p-<platformId>"
  const platform = id.startsWith("o2p-") ? id.slice(4) : null;
  if (isPlatform(platform)) openPlatform(platform, text);
});

function notify(tabId, message) {
  if (!tabId) return;
  chrome.tabs.sendMessage(tabId, { action: ACT.TOAST, message }).catch(() => {});
}

// ---- Keyboard commands --------------------------------------------------

chrome.commands?.onCommand.addListener(async (command) => {
  if (command === "open_library") { openLibrary(); return; }
  if (command === "save_selection") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { action: ACT.REQUEST_SELECTION }, async (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.text) {
        notify(tab.id, "Select some text first");
        return;
      }
      await savePrompt(resp);
      notify(tab.id, "Saved");
    });
  }
});
