// Single source of truth for AI platform definitions.
// Used by the service worker, the library UI, the popup, and any future
// surface that needs to open a platform or label one.

export const PLATFORMS = Object.freeze({
  chatgpt: { label: "ChatGPT", url: "https://chatgpt.com/?q=" },
  claude:  { label: "Claude",  url: "https://claude.ai/new?q=" },
  gemini:  { label: "Gemini",  url: "https://gemini.google.com/app?q=" },
});

export const PLATFORM_IDS = Object.freeze(Object.keys(PLATFORMS));

export function isPlatform(id) {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(PLATFORMS, id);
}

export function platformLabel(id, fallback = "AI") {
  return (PLATFORMS[id] && PLATFORMS[id].label) || fallback;
}

export function platformUrl(id, text) {
  const p = PLATFORMS[id];
  if (!p) return null;
  return p.url + encodeURIComponent(text || "");
}
