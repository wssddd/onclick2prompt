import {
  listPrompts,
  deletePrompt,
  getThumb,
  putThumb,
  putPrompt,
  getPrompt,
  getSettings,
} from "../lib/storage.js";
import { toMarkdown } from "../lib/markdown.js";
import { slugify } from "../lib/id.js";
import { Zip } from "../lib/zip.js";
import { platformLabel, isPlatform } from "../lib/platforms.js";
import { ACT } from "../lib/messages.js";
import { sendToAppleNotes } from "../lib/apple-notes.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// Track blob URLs created for thumbnails so we can revoke them on re-render.
const blobUrls = new Set();
function trackBlobUrl(url) { blobUrls.add(url); return url; }
function revokeAllBlobUrls() {
  for (const u of blobUrls) URL.revokeObjectURL(u);
  blobUrls.clear();
}

const state = {
  all: [],
  filter: { kind: "all", tag: null, source: null, q: "" },
  settings: null,
  selectedId: null,       // id of the currently focused card (for keyboard nav)
  pendingUndo: null,      // { prompt, thumb, timer } for soft delete
};

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function fmtDate(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const fmt = sameYear
    ? { month: "short", day: "numeric" }
    : { year: "numeric", month: "short", day: "numeric" };
  return d.toLocaleDateString(undefined, fmt);
}

function toast(msg, kind = "ok", opts = {}) {
  const t = $("#toast");
  t.innerHTML = "";
  const span = document.createElement("span");
  span.textContent = msg;
  t.appendChild(span);

  if (opts.action) {
    const btn = document.createElement("button");
    btn.className = "undo-btn";
    btn.textContent = opts.action.label || "Undo";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      try { opts.action.onClick(); } finally { hideToast(); }
    });
    t.appendChild(btn);
  }

  t.dataset.kind = kind;
  t.classList.add("show");
  clearTimeout(toast._t);
  const ms = opts.duration ?? 1800;
  toast._t = setTimeout(hideToast, ms);
}
function hideToast() {
  const t = $("#toast");
  t.classList.remove("show");
}

async function load() {
  state.settings = await getSettings();
  state.all = await listPrompts({ limit: 1000 });
  renderRail();
  applyFilter();
  maybeScrollToHash();
}

function maybeScrollToHash() {
  const hash = location.hash.replace(/^#/, "");
  if (!hash) return;
  requestAnimationFrame(() => {
    const el = document.querySelector(`.card[data-id="${CSS.escape(hash)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("is-flash");
    setTimeout(() => el.classList.remove("is-flash"), 1400);
  });
}

function lastPlatform() {
  return (state.settings && (state.settings.lastPlatform || state.settings.defaultPlatform)) || "claude";
}

function matches(p) {
  const f = state.filter;
  if (f.kind === "pinned" && !p.pinned) return false;
  if (f.tag && !(p.tags || []).includes(f.tag)) return false;
  if (f.source && domainOf(p.sourceUrl) !== f.source) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const hay = (
      (p.title || "") + " " +
      (p.body || "") + " " +
      (p.sourceUrl || "") + " " +
      (p.sourceTitle || "") + " " +
      (p.tags || []).join(" ")
    ).toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function applyFilter() {
  const list = state.all.filter(matches);
  renderList(list);
}

function renderRail() {
  const all = state.all;
  $("#c-all").textContent = all.length;
  $("#c-pin").textContent = all.filter((p) => p.pinned).length;

  // Tags
  const tagCounts = new Map();
  const srcCounts = new Map();
  for (const p of all) {
    for (const t of p.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    const d = domainOf(p.sourceUrl);
    if (d) srcCounts.set(d, (srcCounts.get(d) || 0) + 1);
  }

  const tagEl = $("#tag-list");
  tagEl.innerHTML = "";
  if (tagCounts.size === 0) {
    tagEl.innerHTML = `<span class="o2p-faint" style="font-size:12px;padding:0 6px">No tags yet</span>`;
  } else {
    for (const [t, c] of [...tagCounts.entries()].sort((a, b) => b[1] - a[1])) {
      const b = document.createElement("button");
      b.className = "chip" + (state.filter.tag === t ? " is-active" : "");
      b.textContent = `${t} · ${c}`;
      b.addEventListener("click", () => {
        state.filter.tag = state.filter.tag === t ? null : t;
        renderRail();
        applyFilter();
      });
      tagEl.appendChild(b);
    }
  }

  const srcEl = $("#src-list");
  srcEl.innerHTML = "";
  for (const [d, c] of [...srcCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
    const b = document.createElement("button");
    b.className = "chip" + (state.filter.source === d ? " is-active" : "");
    b.textContent = `${d} · ${c}`;
    b.addEventListener("click", () => {
      state.filter.source = state.filter.source === d ? null : d;
      renderRail();
      applyFilter();
    });
    srcEl.appendChild(b);
  }
}

function renderList(list) {
  const grid = $("#grid");
  const emptyAll = $("#empty");
  const emptyFilter = $("#empty-filter");

  // Revoke previously created blob URLs before wiping the DOM.
  revokeAllBlobUrls();

  const isFiltered =
    state.filter.q ||
    state.filter.tag ||
    state.filter.source ||
    state.filter.kind !== "all";

  if (list.length === 0) {
    grid.replaceChildren();
    emptyAll.hidden = !!isFiltered || state.all.length > 0;
    emptyFilter.hidden = !(isFiltered || state.all.length > 0);
    return;
  }
  emptyAll.hidden = true;
  emptyFilter.hidden = true;

  const frag = document.createDocumentFragment();
  const tpl = $("#card-tpl");
  const defP = lastPlatform();
  for (const p of list) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = p.id;
    if (p.pinned) node.classList.add("is-pinned");
    if (state.selectedId === p.id) node.classList.add("is-selected");

    const thumbEl = $(".card-thumb", node);
    if (p.thumbId) {
      getThumb(p.thumbId).then((t) => {
        if (!t || !t.blob) return;
        const url = trackBlobUrl(URL.createObjectURL(t.blob));
        thumbEl.style.backgroundImage = `url(${url})`;
      });
    } else {
      thumbEl.classList.add("is-empty");
    }

    $(".card-title", node).textContent = p.title || "Untitled";
    $(".card-preview", node).textContent = (p.body || "").split(/\r?\n/).find((l) => l.trim()) || "";
    $(".card-src", node).textContent = domainOf(p.sourceUrl) || "—";
    $(".card-date", node).textContent = fmtDate(p.createdAt);
    $(".card-wc", node).textContent = (p.wordCount || 0) + " words";

    const pinBtn = $(".card-pin", node);
    pinBtn.setAttribute("aria-pressed", p.pinned ? "true" : "false");
    pinBtn.title = p.pinned ? "Unpin (P)" : "Pin (P)";

    renderTags($(".card-tags", node), p);

    const sentEl = $(".card-sent", node);
    const lastSent = (p.sentTo || []).slice(-1)[0];
    if (lastSent) {
      const uniq = [...new Set((p.sentTo || []).map((s) => s.platform))];
      const names = uniq.map((k) => platformLabel(k, k)).join(", ");
      sentEl.textContent = `Sent · ${names}`;
      sentEl.title = `Last sent ${new Date(lastSent.at).toLocaleString()}`;
      sentEl.dataset.empty = "0";
    } else {
      sentEl.dataset.empty = "1";
    }

    const primaryBtn = $(".card-act-send-primary", node);
    primaryBtn.textContent = `Send to ${platformLabel(defP)}`;
    primaryBtn.dataset.platform = defP;

    frag.appendChild(node);
  }

  grid.replaceChildren(frag);
}

function renderTags(container, prompt) {
  container.innerHTML = "";
  for (const t of prompt.tags || []) {
    const chip = document.createElement("span");
    chip.className = "card-tag";
    chip.textContent = t;
    container.appendChild(chip);
  }
}

// Delegated click handling for the grid (one listener total).
function onGridClick(e) {
  const actEl = e.target.closest("[data-act]");
  const card = e.target.closest(".card");
  if (!card) return;
  const id = card.dataset.id;

  if (actEl) {
    e.stopPropagation();
    onAction(actEl.dataset.act, id, card);
    return;
  }
  if (e.target.closest(".card-actions")) return;
  // Background click on card → open source url.
  getPrompt(id).then((p) => {
    if (p?.sourceUrl) window.open(p.sourceUrl, "_blank", "noopener");
  });
}

window.addEventListener("beforeunload", revokeAllBlobUrls);

function closeAllCardMenus(except) {
  $$(".card-send-menu").forEach((m) => { if (m !== except) m.hidden = true; });
}
document.addEventListener("click", () => closeAllCardMenus(null));

async function onAction(act, id, node) {
  const p = await getPrompt(id);
  if (!p) return;

  if (act === "open") {
    if (p.sourceUrl) window.open(p.sourceUrl, "_blank", "noopener");
    return;
  }

  if (act === "copy") {
    try {
      await navigator.clipboard.writeText(toMarkdown(p));
      toast("Markdown copied");
    } catch {
      toast("Copy failed", "err");
    }
    return;
  }

  if (act === "download") {
    const md = toMarkdown(p);
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    chrome.downloads?.download({
      url,
      filename: `onclick2prompt/${slugify(p.title)}-${p.id}.md`,
      saveAs: false,
    }, () => setTimeout(() => URL.revokeObjectURL(url), 5000));
    toast("Downloading .md");
    return;
  }

  if (act === "delete") {
    return softDelete(p);
  }

  if (act === "pin") {
    p.pinned = !p.pinned;
    p.updatedAt = Date.now();
    await putPrompt(p);
    state.all = await listPrompts({ limit: 1000 });
    renderRail();
    applyFilter();
    toast(p.pinned ? "Pinned" : "Unpinned");
    return;
  }

  if (act === "edit-tags") {
    openTagEditor(node, p);
    return;
  }

  if (act === "tag-save") {
    const input = $(".card-tag-input", node);
    const raw = (input?.value || "").split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const uniq = [...new Set(raw)];
    p.tags = uniq;
    p.updatedAt = Date.now();
    await putPrompt(p);
    closeTagEditor(node);
    state.all = await listPrompts({ limit: 1000 });
    renderRail();
    applyFilter();
    toast(uniq.length ? `Tags updated (${uniq.length})` : "Tags cleared");
    return;
  }

  if (act === "tag-cancel") {
    closeTagEditor(node);
    return;
  }

  if (act === "note") {
    const md = toMarkdown(p);
    const res = await sendToAppleNotes(md, {
      mode: state.settings?.notesMode || "auto",
      shortcutName: state.settings?.shortcutName || "Onclick2Prompt",
    });
    if (!res.ok) {
      toast("Apple Notes send failed", "err");
      return;
    }
    if (res.mode === "clipboard") {
      toast("Copied — paste into Notes");
    } else {
      toast("Sent to Apple Notes");
    }
    return;
  }

  if (act === "send-toggle") {
    const menu = node && $(".card-send-menu", node);
    if (!menu) return;
    const willOpen = menu.hidden;
    closeAllCardMenus(willOpen ? menu : null);
    menu.hidden = !willOpen;
    return;
  }

  if (act === "send-default") {
    const platform = $(".card-act-send-primary", node).dataset.platform || lastPlatform();
    return sendSaved(p.id, platform);
  }

  if (act.startsWith("send-")) {
    const platform = act.slice(5);
    if (!isPlatform(platform)) return;
    return sendSaved(p.id, platform);
  }
}

function openTagEditor(node, p) {
  if (!node) return;
  $(".card-tags", node).hidden = true;
  const ed = $(".card-tag-editor", node);
  ed.hidden = false;
  const input = $(".card-tag-input", ed);
  input.value = (p.tags || []).join(", ");
  input.focus();
  input.select();
  const onKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); onAction("tag-save", p.id, node); }
    else if (e.key === "Escape") { e.preventDefault(); closeTagEditor(node); }
  };
  input.addEventListener("keydown", onKey, { once: false });
  ed._keyHandler = onKey;
}

function closeTagEditor(node) {
  if (!node) return;
  const ed = $(".card-tag-editor", node);
  if (ed._keyHandler) {
    const input = $(".card-tag-input", ed);
    input?.removeEventListener("keydown", ed._keyHandler);
    ed._keyHandler = null;
  }
  ed.hidden = true;
  const tags = $(".card-tags", node);
  if (tags) tags.hidden = false;
}

async function softDelete(prompt) {
  // Keep a snapshot so Undo restores body + thumb faithfully.
  const snapshot = { ...prompt };
  let thumbSnapshot = null;
  if (prompt.thumbId) {
    try { thumbSnapshot = await getThumb(prompt.thumbId); } catch { /* ignore */ }
  }

  // Commit the delete + refresh immediately so the card disappears.
  await deletePrompt(prompt.id);
  state.all = await listPrompts({ limit: 1000 });
  renderRail();
  applyFilter();

  // If there's already a pending undo, just let it expire — we can only
  // track one at a time (simpler and matches user mental model).
  if (state.pendingUndo?.timer) clearTimeout(state.pendingUndo.timer);

  const DURATION = 6000;
  const timer = setTimeout(() => {
    state.pendingUndo = null;
    hideToast();
  }, DURATION);
  state.pendingUndo = { prompt: snapshot, thumb: thumbSnapshot, timer };

  toast(`Deleted "${snapshot.title || "Untitled"}"`, "ok", {
    duration: DURATION,
    action: {
      label: "Undo",
      onClick: () => restorePending(),
    },
  });
}

async function restorePending() {
  const pending = state.pendingUndo;
  if (!pending) return;
  clearTimeout(pending.timer);
  state.pendingUndo = null;
  try {
    if (pending.thumb) {
      await putThumb(pending.thumb);
    }
    await putPrompt(pending.prompt);
    state.all = await listPrompts({ limit: 1000 });
    renderRail();
    applyFilter();
    toast("Restored");
  } catch (e) {
    console.error("restore failed", e);
    toast("Restore failed", "err");
  }
}

async function sendSaved(id, platform) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: ACT.SEND_PROMPT, id, platform }, async (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.ok) {
        toast("Send failed", "err");
        resolve(false);
        return;
      }
      toast(`Sent to ${platformLabel(resp.sentTo, platform)}`);
      state.settings = await getSettings();
      state.all = await listPrompts({ limit: 1000 });
      applyFilter();
      resolve(true);
    });
  });
}

// Wire top bar
$("#q").addEventListener("input", (e) => {
  state.filter.q = e.target.value.trim();
  applyFilter();
});
$$(".lib-nav-item").forEach((b) => {
  b.addEventListener("click", () => {
    setKind(b.dataset.filter);
  });
});
$("#act-refresh").addEventListener("click", load);
$("#act-export").addEventListener("click", onExportZip);
$("#act-shortcuts").addEventListener("click", () => $("#kbd-dialog").showModal());
$("#grid").addEventListener("click", onGridClick);
$("#clear-filters").addEventListener("click", () => {
  state.filter = { kind: "all", tag: null, source: null, q: "" };
  $("#q").value = "";
  $$(".lib-nav-item").forEach((x) => x.classList.toggle("is-active", x.dataset.filter === "all"));
  renderRail();
  applyFilter();
});

function setKind(kind) {
  $$(".lib-nav-item").forEach((x) => x.classList.toggle("is-active", x.dataset.filter === kind));
  state.filter.kind = kind;
  applyFilter();
}

// ---- Keyboard navigation ------------------------------------------------

function visibleCards() {
  return $$(".card", $("#grid"));
}
function selectCard(id, { scroll = true } = {}) {
  state.selectedId = id;
  $$(".card.is-selected").forEach((c) => c.classList.remove("is-selected"));
  if (!id) return;
  const el = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.add("is-selected");
  el.focus({ preventScroll: true });
  if (scroll) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function moveSelection(delta) {
  const cards = visibleCards();
  if (cards.length === 0) return;
  const idx = cards.findIndex((c) => c.dataset.id === state.selectedId);
  let next;
  if (idx < 0) next = delta > 0 ? 0 : cards.length - 1;
  else next = Math.min(cards.length - 1, Math.max(0, idx + delta));
  selectCard(cards[next].dataset.id);
}

function isEditableTarget(t) {
  if (!t) return false;
  const tag = (t.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (t.isContentEditable) return true;
  return false;
}

document.addEventListener("keydown", async (e) => {
  // Dialog handles its own keys.
  if ($("#kbd-dialog")?.open) return;

  // "/" focuses search (the only shortcut allowed while an input is focused
  // would be Escape to blur it).
  if (!isEditableTarget(e.target) && (e.key === "/" || e.key === "?")) {
    if (e.key === "?") {
      e.preventDefault();
      $("#kbd-dialog").showModal();
      return;
    }
    e.preventDefault();
    $("#q").focus();
    $("#q").select();
    return;
  }
  if (e.target === $("#q") && e.key === "Escape") {
    $("#q").blur();
    return;
  }
  if (isEditableTarget(e.target)) return;

  // Global shortcuts (no modifier keys)
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); moveSelection(+1); return; }
  if (e.key === "k" || e.key === "ArrowUp")   { e.preventDefault(); moveSelection(-1); return; }
  if (e.key === "r" || e.key === "R") { e.preventDefault(); load(); return; }

  if (!state.selectedId) return;
  const id = state.selectedId;
  const node = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (!node) return;

  switch (e.key) {
    case "Enter":    e.preventDefault(); onAction("open", id, node); break;
    case "s":        e.preventDefault(); onAction("send-default", id, node); break;
    case "c":        e.preventDefault(); onAction("copy", id, node); break;
    case "d":        e.preventDefault(); onAction("download", id, node); break;
    case "n":        e.preventDefault(); onAction("note", id, node); break;
    case "p":        e.preventDefault(); onAction("pin", id, node); break;
    case "t":        e.preventDefault(); onAction("edit-tags", id, node); break;
    case "Delete":
    case "Backspace":
      e.preventDefault(); onAction("delete", id, node); break;
    case "Escape":   e.preventDefault(); selectCard(null); closeAllCardMenus(null); break;
  }
});

async function onExportZip() {
  const all = state.all.filter(matches); // export current filter
  if (all.length === 0) {
    toast("Nothing to export", "err");
    return;
  }
  const btn = $("#act-export");
  const originalLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Building…";

  try {
    const zip = new Zip();

    // Index
    const byMonth = new Map();
    for (const p of all) {
      const key = new Date(p.createdAt).toISOString().slice(0, 7);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key).push(p);
    }
    const idxLines = [
      "# onclick2prompt export",
      "",
      `Exported ${new Date().toISOString()} — ${all.length} prompt${all.length === 1 ? "" : "s"}.`,
      "",
    ];
    for (const [month, items] of [...byMonth.entries()].sort().reverse()) {
      idxLines.push(`## ${month}`, "");
      for (const p of items.sort((a, b) => b.createdAt - a.createdAt)) {
        const file = `prompts/${slugify(p.title)}-${p.id}.md`;
        const tags = (p.tags || []).length ? ` _(${(p.tags || []).join(", ")})_` : "";
        idxLines.push(`- [${p.title || "Untitled"}](./${file})${tags}`);
      }
      idxLines.push("");
    }
    zip.addText("index.md", idxLines.join("\n"));

    // Prompts + thumbs
    for (const p of all) {
      let thumbPath = "";
      if (p.thumbId) {
        try {
          const t = await getThumb(p.thumbId);
          if (t && t.blob) {
            thumbPath = `./thumbs/${p.id}.png`;
            await zip.addBlob(`thumbs/${p.id}.png`, t.blob);
          }
        } catch { /* skip */ }
      }
      const md = toMarkdown(p, { thumbPath });
      zip.addText(`prompts/${slugify(p.title)}-${p.id}.md`, md);
    }

    const archive = zip.build();
    const url = URL.createObjectURL(archive);
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const filename = `onclick2prompt-${stamp}.zip`;

    // Prefer chrome.downloads when available (no navigation). Fall back to <a download>.
    if (chrome?.downloads?.download) {
      chrome.downloads.download({ url, filename, saveAs: true }, () => {
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      });
    } else {
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    toast(`Exported ${all.length} prompts`);
  } catch (e) {
    console.error(e);
    toast("Export failed", "err");
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

load();
