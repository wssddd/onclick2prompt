# onclick2prompt — Technical Design

> Version: v2.0 (planning)
> Status: P0 — Foundation (this document). No code changes yet.
> Last updated: 2026-04-24

---

## 1. Goals

onclick2prompt is a Chrome (MV3) extension that lets a user, while browsing any website:

1. **Select** a good prompt they find in the wild.
2. **Send** it with one click to ChatGPT, Claude, or Gemini.
3. **Save** it locally as a Markdown file with YAML front-matter (title, source URL, tags, date, optional thumbnail).
4. **Capture a thumbnail** — if the selection sits near an image on the page, grab the nearest `<img>`, resize it to a small PNG, and store it alongside the prompt.
5. **Browse / search / export** the saved prompts in a dedicated Library page.
6. **Bulk export** everything as a `.zip` (extractable by any `rar`/`unrar`/Keka tool).
7. **Optionally push to Apple Notes** via a user-installed macOS Shortcut, with a clipboard fallback.

The design must stay **lean, vanilla, MV3-clean** (no bundler required) and look like **Claude.ai** — warm, editorial, mostly monochrome, one coral accent.

---

## 2. Non-goals (explicitly out of scope)

- No remote backend, no account, no analytics.
- No AI inference inside the extension — we only route selected text to existing AI web UIs.
- No rich WYSIWYG editor for prompts (textarea + markdown preview is enough).
- No cross-device sync in v2 (export/import `.zip` is the escape hatch).
- No native `.rar` writer (browsers can't; `.zip` opens in every `.rar` extractor).

---

## 3. High-level architecture

```
 ┌─────────────────────────────────────────────────────────────┐
 │  Any webpage (content script: content/selection.js)         │
 │   ├── Text selection → floating ✨ button                   │
 │   ├── Menu: ChatGPT · Claude · Gemini · Save · Save+Send    │
 │   └── Thumbnail capture (content/capture.js)                │
 └────────────────────┬────────────────────────────────────────┘
                      │ chrome.runtime.sendMessage
                      ▼
 ┌─────────────────────────────────────────────────────────────┐
 │  Service worker (background/service-worker.js)              │
 │   ├── Route to AI platform (URL-param open)                 │
 │   ├── Persist prompt via lib/storage.js (IndexedDB)         │
 │   ├── Context-menu entries (Send to…, Save)                 │
 │   └── chrome.downloads for .md / .zip export                │
 └────────────────────┬────────────────────────────────────────┘
                      │
                      ▼
 ┌─────────────────────────────────────────────────────────────┐
 │  IndexedDB (two stores)                                     │
 │   ├── prompts   : metadata + markdown body                  │
 │   └── thumbs    : Blob (image/png)                          │
 │                                                             │
 │  chrome.storage.local : settings only                       │
 └─────────────────────────────────────────────────────────────┘
                      ▲
                      │
 ┌────────────────────┴────────────────────────────────────────┐
 │  UI surfaces                                                │
 │   ├── popup.html     — 280px launcher (Open Library + tgls) │
 │   └── library.html   — full-page tab (grid, search, export) │
 └─────────────────────────────────────────────────────────────┘
```

Single content script on `<all_urls>`. Service worker stays tiny and stateless. All data lives in IndexedDB; the popup and library page talk to the same store via `lib/storage.js`.

---

## 4. File layout

```
onclick2prompt/
├── manifest.json
├── background/
│   └── service-worker.js            # routing, context menus, downloads
├── content/
│   ├── selection.js                 # floating button, selection hooks
│   ├── selection.css                # Claude-style floating UI
│   └── capture.js                   # nearest-image thumbnail capture
├── lib/
│   ├── storage.js                   # IndexedDB wrapper (prompts, thumbs)
│   ├── markdown.js                  # front-matter + body serializer
│   ├── zip.js                       # minimal zip writer (MIT, inlined)
│   ├── apple-notes.js               # shortcuts:// URL + clipboard fallback
│   └── id.js                        # time-sortable id generator
├── ui/
│   ├── popup.html                   # 280px popup
│   ├── popup.css
│   ├── popup.js
│   ├── library.html                 # full-page library
│   ├── library.css
│   └── library.js
├── assets/
│   ├── fonts/                       # optional self-hosted serif
│   └── shortcut/
│       └── Onclick2Prompt.shortcut  # user imports once on macOS
├── icons/                           # 16 / 48 / 128 PNG (warm mark)
├── TECH.md                          # this document
├── README.md
└── package.json
```

No build step. Everything is plain ES modules (`type="module"` in HTML, `import` in JS) served directly from the extension.

---

## 5. manifest.json (MV3) — target shape

```jsonc
{
  "manifest_version": 3,
  "name": "onclick2prompt",
  "version": "2.0.0",
  "description": "Select, send, and save great prompts from any website.",

  "permissions": [
    "storage",
    "contextMenus",
    "tabs",
    "downloads",
    "scripting",
    "clipboardWrite"
  ],

  "host_permissions": [
    "https://chatgpt.com/*",
    "https://chat.openai.com/*",
    "https://claude.ai/*",
    "https://gemini.google.com/*"
  ],

  "action": {
    "default_popup": "ui/popup.html",
    "default_title": "onclick2prompt",
    "default_icon": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
  },

  "icons": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" },

  "background": { "service_worker": "background/service-worker.js", "type": "module" },

  "content_scripts": [{
    "matches": ["<all_urls>"],
    "js": ["content/selection.js"],
    "css": ["content/selection.css"],
    "run_at": "document_idle"
  }],

  "web_accessible_resources": [{
    "resources": ["ui/library.html", "ui/library.css", "ui/library.js", "assets/*", "lib/*"],
    "matches": ["<all_urls>"]
  }],

  "commands": {
    "save_selection":   { "suggested_key": { "default": "Ctrl+Shift+S", "mac": "Command+Shift+S" }, "description": "Save current selection" },
    "open_library":     { "suggested_key": { "default": "Ctrl+Shift+L", "mac": "Command+Shift+L" }, "description": "Open onclick2prompt library" }
  }
}
```

Permissions rationale:
- `storage` — settings.
- `contextMenus` — right-click send/save.
- `tabs` — open AI platforms / library.
- `downloads` — write `.md` / `.zip` to user's Downloads.
- `scripting` — inject thumbnail capture on-demand (activeTab fallback).
- `clipboardWrite` — Apple Notes clipboard fallback.

---

## 6. Data model

### 6.1 Prompt record (IndexedDB store: `prompts`)

```ts
interface Prompt {
  id: string;              // "p_20260424T100000_ab12" — time-sortable
  title: string;           // user-editable, auto-proposed from first line
  body: string;            // the selected text, markdown
  sourceUrl: string;       // where it was captured
  sourceTitle: string;     // document.title at capture time
  tags: string[];
  createdAt: number;       // Date.now()
  updatedAt: number;
  sentTo: Array<{ platform: "chatgpt"|"claude"|"gemini"; at: number }>;
  thumbId: string | null;  // FK → thumbs.id
  wordCount: number;
  pinned?: boolean;
}
```

Indexes: `createdAt`, `tags` (multiEntry), `sourceUrl`.

### 6.2 Thumbnail record (IndexedDB store: `thumbs`)

```ts
interface Thumb {
  id: string;     // "t_<promptId>"
  blob: Blob;     // image/png, <= 256px longest side
  w: number;
  h: number;
  bytes: number;
}
```

### 6.3 Settings (`chrome.storage.local`)

```ts
interface Settings {
  defaultPlatform: "chatgpt"|"claude"|"gemini";
  saveOnSend: boolean;           // auto-save when sending
  captureThumb: "auto"|"off";    // nearest-image capture
  shortcutName: string;          // macOS Shortcut name (default: "Onclick2Prompt")
  theme: "claude";               // future-proofed
}
```

---

## 7. Markdown file format

Every saved prompt can be exported (single or bulk) as a `.md` with YAML front-matter:

```md
---
id: p_20260424T100000_ab12
title: Prompt for cold outreach
source: https://example.com/post
sourceTitle: "Writing cold emails that convert — Example.com"
created: 2026-04-24T10:00:00.000Z
updated: 2026-04-24T10:00:00.000Z
tags: [outreach, sales]
sentTo: [claude]
thumb: ./thumbs/p_20260424T100000_ab12.png
wordCount: 142
---

<the prompt body as the user selected it, verbatim>
```

Bulk export layout inside the generated `.zip`:

```
onclick2prompt-YYYYMMDD.zip
├── index.md                 # table of contents (auto)
├── prompts/
│   ├── p_2026…_ab12.md
│   └── …
└── thumbs/
    └── p_2026…_ab12.png
```

`index.md` groups prompts by month and lists them with their tags and first-line preview.

---

## 8. Claude.ai-inspired design system

### 8.1 Philosophy
Warm, editorial, quiet. Monochrome surfaces with **one** burnt-coral accent reserved for primary CTAs and active tabs. No gradients. No multicolor logos or badges. Generous whitespace. Hairline 1px warm-gray borders. Serif for display text, sans for UI, monospace for code/body preview.

### 8.2 Tokens

```css
:root {
  /* Surfaces */
  --bg:          #F5F1EB;   /* warm cream, page background */
  --surface:     #FFFDF8;   /* cards, popovers */
  --surface-2:   #EFE9DE;   /* subtle hover */
  --line:        #E3DCCF;   /* hairline border */
  --line-strong: #C9BFAE;

  /* Ink */
  --ink:         #1F1B16;
  --ink-muted:   #5C554C;
  --ink-faint:   #8A8173;

  /* Accent (use sparingly) */
  --accent:      #D97757;
  --accent-ink:  #FFFDF8;
  --accent-soft: #F2D9CB;

  /* Status (muted, no neon) */
  --ok:      #5E7D4F;
  --warn:    #B57B2B;
  --danger:  #9B3B2E;

  /* Shape */
  --radius:   10px;
  --radius-sm: 6px;
  --shadow:   0 1px 2px rgba(31,27,22,.04), 0 8px 24px rgba(31,27,22,.06);

  /* Type */
  --font-serif: "Tiempos Text", "Charter", "Iowan Old Style", Georgia, serif;
  --font-sans:  "Styrene A", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-mono:  "JetBrains Mono", "SFMono-Regular", ui-monospace, Menlo, monospace;

  /* Scale (modular, base 15px) */
  --fs-xs: 12px; --fs-sm: 13px; --fs-md: 15px; --fs-lg: 18px; --fs-xl: 22px; --fs-2xl: 28px;
  --lh: 1.55;
}
```

### 8.3 Component rules
- Headings use `--font-serif`, regular weight, tight tracking.
- Body and UI labels use `--font-sans`.
- Buttons: 32px tall, `--radius-sm`, 1px border `--line-strong`; primary button fills with `--accent`, white ink.
- Inputs: cream `--surface`, 1px `--line` border, focus ring is `--accent` at 30% alpha (no halo).
- Cards: `--surface`, 1px `--line`, `--shadow` only on hover.
- Tags: lowercase, serif, 11.5px, `--ink-muted`, no background chip — just a middle dot separator.
- Icons: 16px stroke-1.5, currentColor only. No emoji in chrome UI (emoji allowed only in floating selection button for familiarity).

### 8.4 Floating selection button (v2)
Replaces the current gradient circle. Spec:
- 28px pill, `--surface`, 1px `--line`, `--shadow`.
- Inside: a small coral dot (6px) + label "Prompt" in `--font-sans` 12px.
- Menu expands downward as a card with 5 items: ChatGPT / Claude / Gemini / Save / Save + Send. Each row has a 14px monochrome glyph + label. No emoji.
- Dismisses on outside click, `Escape`, or selection clear.

---

## 9. Flows

### 9.1 Select → Send (existing, restyled)
`mouseup` → selection length 1..10000 chars → floating button appears at end of range. Click platform → service worker opens `https://<platform>/?q=<encoded>` in a new tab. If `saveOnSend` is on, also persists before opening.

### 9.2 Save
Click **Save** on floating button (or `⌘⇧S`) → content script sends:
```js
{ action: "save", text, sourceUrl, sourceTitle, thumbCandidate }
```
Service worker:
1. Calls `capture.js` (if enabled) to produce a 256px PNG `Blob`.
2. Builds `Prompt` + `Thumb` records via `lib/storage.js`.
3. Returns `{ ok, id }` → content script shows a toast "Saved ✓ Open Library".

### 9.3 Thumbnail capture (capture.js)
Algorithm:
1. Find the `Range` of the selection → nearest common ancestor.
2. Walk up up to 6 levels looking for `<img>`, `<picture>`, or `<figure>` descendants; also check sibling sections.
3. Pick the image with the largest rendered area that is `> 64px` in both dimensions.
4. `fetch()` its `currentSrc` (same-origin or CORS-allowed); if blocked, draw it via `drawImage` from the live DOM into an `OffscreenCanvas` (tainted → skip).
5. Resize so longest side = 256px, encode `image/png`, return `Blob`.
6. Fall back to `null` on any failure (never block save).

### 9.4 Library
`ui/library.html` — full-page tab.
- Top bar: serif wordmark "onclick2prompt" · search input · tag filter · [Export .zip] · [Settings].
- Two-column layout: left filter rail (All / Pinned / by tag / by source domain), right prompt grid.
- Card: thumbnail (if any) 48x48 left, title (serif), first-line preview (mono 12px), source domain + date (muted). Hover reveals actions: Open source · Copy MD · Send to AI ▾ · Download .md · Send to Apple Notes · Delete.
- Empty state: a single paragraph in serif italic, "You haven't saved any prompts yet. Select text on any page and click ✨."

### 9.5 Single `.md` export
`lib/markdown.js` → string → `URL.createObjectURL(new Blob([...], { type: "text/markdown" }))` → `chrome.downloads.download({ url, filename: "onclick2prompt/<slug>.md" })`.

### 9.6 Bulk `.zip` export
`lib/zip.js` (~3 KB, MIT, no deps, STORE + DEFLATE optional) assembles:
- `index.md`
- `prompts/*.md`
- `thumbs/*.png`
Then `chrome.downloads.download({ url: blobUrl, filename: "onclick2prompt-YYYYMMDD.zip" })`.

### 9.7 Apple Notes bridge
Two paths, tried in order:

**A. macOS Shortcut (preferred)**
We ship `assets/shortcut/Onclick2Prompt.shortcut`. User double-clicks once to import. The shortcut accepts text input and creates a new note with that text in a configurable folder.

From the extension we open:
```
shortcuts://run-shortcut?name=Onclick2Prompt&input=text&text=<encoded-md>
```
…using `chrome.tabs.create({ url })`. macOS routes it to the Shortcuts app.

**B. Clipboard fallback**
If the user is not on macOS, or the shortcut isn't installed, we:
1. Copy the full `.md` to the clipboard (`navigator.clipboard.writeText`).
2. Open `notes://` (opens Apple Notes on macOS) or show a toast "Copied — paste into Notes".

The Library exposes this as a single button; the extension doesn't try to detect "is the Shortcut installed" (not possible from a web context). It just tries A, and the user can fall back to B from the settings.

---

## 10. Security & privacy

- All data stays local. No network calls except the user explicitly opening an AI platform URL.
- Content script only reads `window.getSelection()`; never scrapes the page silently.
- `host_permissions` scoped to ChatGPT/Claude/Gemini hosts only. `<all_urls>` is used **only** for content-script selection detection, which requires no origin access beyond reading the selection.
- No `eval`, no remote scripts, strict default CSP from MV3.
- Exported `.md` / `.zip` contain only what the user saved.
- Clipboard writes happen only on explicit user action.

---

## 11. Error handling & edge cases

| Case | Behavior |
|---|---|
| Selection > 10,000 chars | Truncate with visible "…" + toast "Trimmed to 10k chars". |
| IndexedDB quota error | Toast with "Storage full — export and clear?" → deep link to Library → Settings. |
| Cross-origin image (tainted canvas) | Skip thumbnail, save prompt without it. |
| Platform URL param fails to prefill | Still opens the platform with the query; fallback to clipboard. |
| Service worker asleep | All requests routed through `chrome.runtime.sendMessage`; SW wakes automatically. |
| Extension update with schema change | `storage.js` reads `schemaVersion`, runs migrations idempotently. |

---

## 12. Testing strategy

- Manual: a checklist in `tests/manual-checklist.md` for each phase (select / send / save / thumb / library / export / Notes).
- Lightweight unit tests via `node --test` on pure modules (`markdown.js`, `zip.js`, `id.js`). No DOM-heavy tests.
- Load-unpacked smoke test on: ChatGPT, Claude, Gemini, Wikipedia, a Medium article, a GitHub README — representative of CORS/selection variety.

---

## 13. Roadmap

| Phase | Deliverable | Exit criteria |
|---|---|---|
| **P0** (this doc) | `TECH.md`, design tokens | Approved. |
| **P1** Core MVP | Floating button v2, storage, markdown serializer, library page, popup launcher | User can select → save → find it in Library → copy/open source. |
| **P2** Media & export | `capture.js`, per-item `.md`, bulk `.zip` | `zip` downloads with thumbs; single `.md` downloads work. |
| **P3** Send-to-AI upgraded | Save+Send action, sentTo history, right-click menu | Floating menu has all 5 actions; context menu mirrors. |
| **P4** Apple Notes bridge | `.shortcut` file + docs, `shortcuts://` URL, clipboard fallback | macOS user can one-click push a prompt into Notes. |
| **P5** Polish | Keyboard shortcuts, tag editor, empty states, undo delete | All flows feel finished; no TODOs in UI strings. |

Each phase ends with a working extension loadable via `chrome://extensions` → **Load unpacked**.

---

## 14. Open questions / deferred

- Self-hosted display serif (Tiempos is licensed). Default to Charter / Georgia; add custom font only if user supplies a license.
- Firefox port: MV3 parity is close but `chrome.downloads` filename paths differ — defer.
- iCloud sync for Apple Notes two-way sync: out of scope; the Shortcut is one-way.
- Encryption at rest for IndexedDB: not in v2; revisit if users request.
- Image formats beyond PNG: deferred (PNG is lossless and universally supported for small thumbs).

---

## 15. Glossary

- **Prompt** — a saved chunk of markdown the user captured from a webpage.
- **Thumb** — a ≤256px PNG associated with a prompt.
- **Library** — the full-page UI listing all prompts.
- **Platform** — one of ChatGPT, Claude, Gemini (v2).
- **Shortcut** — a macOS Shortcuts app flow, imported by the user once.

---

*End of TECH.md. Next step: P1 — Core MVP, after your review of this document.*
