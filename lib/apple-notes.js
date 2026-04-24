// Apple Notes bridge.
//
// Chrome extensions can't write directly to Apple Notes. We use one of two
// paths:
//
//   A. macOS Shortcut (preferred)
//      The user imports assets/shortcut/Onclick2Prompt.shortcut once.
//      We then open:
//        shortcuts://run-shortcut?name=<name>&input=text&text=<md>
//      macOS hands this URL to the Shortcuts app which creates the note.
//
//   B. Clipboard fallback
//      Copy the full .md to the clipboard, then open `notes://` which
//      focuses the Notes app on macOS. The user pastes (Cmd+V).
//
// The two paths are unified behind `sendToAppleNotes(markdown, settings)`
// which returns { ok, mode: "shortcut"|"clipboard"|"noop", reason? }.

export const NOTES_MODES = Object.freeze({
  AUTO:      "auto",       // try shortcut, fall back to clipboard
  SHORTCUT:  "shortcut",   // only shortcut
  CLIPBOARD: "clipboard",  // only clipboard + open Notes
});

// Shortcuts URLs have a practical length limit (macOS honors URLs up to
// ~8KB reliably; Safari/Chrome can truncate longer ones). Above this we
// fall back to clipboard automatically.
const SHORTCUT_URL_MAX = 6000;

export function buildShortcutUrl(shortcutName, markdown) {
  const name = encodeURIComponent(shortcutName || "Onclick2Prompt");
  const text = encodeURIComponent(markdown || "");
  // shortcuts:// accepts input=text and text=<…>. The "input=text" param
  // tells Shortcuts that the incoming value is a plain-text input.
  return `shortcuts://run-shortcut?name=${name}&input=text&text=${text}`;
}

// Open a shortcuts:// URL in a way Chrome will let macOS handle.
// `chrome.tabs.create` works but leaves an empty tab behind; opening via a
// temporary <a> with target=_blank inside a user-gesture context is cleaner
// when called from a page (library / popup). We expose both.
export function openShortcutUrlViaAnchor(url) {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_self";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  // Remove on next tick; some browsers need the element to stay briefly.
  setTimeout(() => a.remove(), 0);
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  // Fallback: hidden textarea + execCommand (older surfaces).
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand && document.execCommand("copy");
    ta.remove();
    return !!ok;
  } catch {
    return false;
  }
}

// Best-effort focus on the Apple Notes app (macOS only). Fails silently on
// other platforms — the browser simply won't know what to do with the URL.
export function openNotesApp() {
  try {
    // Using location.href from a user-gesture context is the most reliable
    // way to hand a custom-scheme URL to the OS.
    window.open("notes://", "_self");
  } catch {
    /* ignore */
  }
}

export function isLikelyMacOs() {
  const ua = navigator.userAgent || "";
  const plat = navigator.platform || "";
  return /Mac|Macintosh/i.test(ua + " " + plat) && !/iPhone|iPad|iPod/i.test(ua);
}

// Main entry point. `markdown` is the already-serialized .md string.
// `opts.mode` ∈ NOTES_MODES (default auto). `opts.shortcutName` is the
// name the user gave the Shortcut on import.
export async function sendToAppleNotes(markdown, opts = {}) {
  const mode = opts.mode || NOTES_MODES.AUTO;
  const name = opts.shortcutName || "Onclick2Prompt";
  const url  = buildShortcutUrl(name, markdown);

  const tryShortcut =
    mode === NOTES_MODES.SHORTCUT ||
    (mode === NOTES_MODES.AUTO && url.length <= SHORTCUT_URL_MAX);

  if (tryShortcut) {
    try {
      openShortcutUrlViaAnchor(url);
      return { ok: true, mode: "shortcut" };
    } catch (e) {
      if (mode === NOTES_MODES.SHORTCUT) {
        return { ok: false, mode: "noop", reason: String(e && e.message || e) };
      }
      // else fall through to clipboard
    }
  }

  if (mode === NOTES_MODES.SHORTCUT) {
    return { ok: false, mode: "noop", reason: "payload too large for shortcut url" };
  }

  // Clipboard path
  const copied = await copyToClipboard(markdown);
  if (!copied) {
    return { ok: false, mode: "noop", reason: "clipboard write failed" };
  }
  openNotesApp();
  return { ok: true, mode: "clipboard" };
}
