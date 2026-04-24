import { countPrompts, getSettings, setSettings } from "../lib/storage.js";
import { platformLabel } from "../lib/platforms.js";
import { ACT } from "../lib/messages.js";

const $ = (s) => document.querySelector(s);

async function init() {
  // Count
  try {
    $("#pop-count").textContent = String(await countPrompts());
  } catch {
    $("#pop-count").textContent = "0";
  }

  // Settings
  const s = await getSettings();
  $("#pop-platform").value = s.defaultPlatform;
  $("#pop-saveonsend").checked = !!s.saveOnSend;
  $("#pop-notesmode").value = s.notesMode || "auto";
  $("#pop-shortcut").value = s.shortcutName || "Onclick2Prompt";

  const last = s.lastPlatform || s.defaultPlatform;
  $("#pop-last").textContent = "Last: " + platformLabel(last, "—");

  $("#pop-platform").addEventListener("change", (e) => {
    setSettings({ defaultPlatform: e.target.value });
  });
  $("#pop-saveonsend").addEventListener("change", (e) => {
    setSettings({ saveOnSend: e.target.checked });
  });
  $("#pop-notesmode").addEventListener("change", (e) => {
    setSettings({ notesMode: e.target.value });
  });
  $("#pop-shortcut").addEventListener("change", (e) => {
    const v = (e.target.value || "").trim() || "Onclick2Prompt";
    setSettings({ shortcutName: v });
    e.target.value = v;
  });

  $("#pop-open").addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("ui/library.html") });
    window.close();
  });

  $("#pop-save").addEventListener("click", async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { action: ACT.REQUEST_SELECTION }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.text) {
        $("#pop-hint").textContent = "No selection on current tab";
        return;
      }
      chrome.runtime.sendMessage({ action: ACT.SAVE, ...resp }, (r) => {
        if (r?.ok) {
          $("#pop-hint").textContent = "Saved ✓";
          countPrompts().then((n) => ($("#pop-count").textContent = String(n)));
        } else {
          $("#pop-hint").textContent = "Save failed";
        }
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", init);
