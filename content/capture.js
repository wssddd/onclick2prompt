// Thumbnail capture for onclick2prompt.
// Finds the image most likely to represent the current selection and
// returns a base64 PNG <= 256px on the longest side.
//
// Runs inside the page context (content script scope), so it can read the
// live DOM. Result is transferred to the service worker via message.

(() => {
  if (window.__o2pCapture) return;

  const MIN_SIDE = 64;
  const MAX_SIDE = 256;
  const WALK_UP  = 6;

  function rectArea(r) { return Math.max(0, r.width) * Math.max(0, r.height); }

  function rangeAnchor(selection) {
    if (!selection || selection.rangeCount === 0) return null;
    const r = selection.getRangeAt(0);
    const node = r.commonAncestorContainer;
    return node.nodeType === 1 ? node : node.parentElement;
  }

  function collectCandidates(anchor) {
    const seen = new Set();
    const out = [];
    let el = anchor;
    for (let i = 0; i < WALK_UP && el; i++, el = el.parentElement) {
      if (!el || seen.has(el)) continue;
      seen.add(el);
      const imgs = el.querySelectorAll ? el.querySelectorAll("img, picture img") : [];
      for (const img of imgs) out.push(img);
      // Also check immediate siblings of the anchor's ancestors
      let s = el.previousElementSibling;
      for (let k = 0; k < 2 && s; k++, s = s.previousElementSibling) {
        if (s.querySelectorAll) out.push(...s.querySelectorAll("img"));
      }
      s = el.nextElementSibling;
      for (let k = 0; k < 2 && s; k++, s = s.nextElementSibling) {
        if (s.querySelectorAll) out.push(...s.querySelectorAll("img"));
      }
    }
    return Array.from(new Set(out));
  }

  function pickBest(candidates) {
    let best = null;
    let bestArea = 0;
    for (const img of candidates) {
      if (!img.complete || !img.naturalWidth) continue;
      const r = img.getBoundingClientRect();
      if (r.width < MIN_SIDE || r.height < MIN_SIDE) continue;
      const a = rectArea(r);
      if (a > bestArea) { best = img; bestArea = a; }
    }
    return best;
  }

  function sizeTo(w, h, max) {
    if (w <= max && h <= max) return { w: Math.round(w), h: Math.round(h) };
    const scale = max / Math.max(w, h);
    return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
  }

  async function fetchAsBitmap(url) {
    // Try fetch-as-blob first; works for same-origin and CORS-friendly hosts.
    try {
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error("bad status " + res.status);
      const blob = await res.blob();
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  }

  async function domDrawFallback(img, canvas, ctx, w, h) {
    // Attempts to draw via the live <img>. If the image was loaded without
    // crossorigin, the canvas becomes tainted and toDataURL will throw.
    try {
      ctx.drawImage(img, 0, 0, w, h);
      const url = canvas.toDataURL("image/png");
      return url;
    } catch {
      return null;
    }
  }

  async function encode(imgLike, w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(imgLike, 0, 0, w, h);
    try {
      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  async function capture() {
    try {
      const sel = window.getSelection();
      const anchor = rangeAnchor(sel);
      if (!anchor) return null;

      const candidates = collectCandidates(anchor);
      if (candidates.length === 0) return null;

      const img = pickBest(candidates);
      if (!img) return null;

      const src = img.currentSrc || img.src;
      if (!src) return null;

      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) return null;
      const { w, h } = sizeTo(natW, natH, MAX_SIDE);

      // Preferred path: fetch as CORS blob → ImageBitmap → canvas → PNG.
      const bmp = await fetchAsBitmap(src);
      if (bmp) {
        const dataUrl = await encode(bmp, w, h);
        bmp.close?.();
        if (dataUrl) return { dataUrl, w, h, src };
      }

      // Fallback: draw the already-loaded DOM <img>. May be tainted.
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h);
      const dataUrl = await domDrawFallback(img, canvas, ctx, w, h);
      if (dataUrl) return { dataUrl, w, h, src };

      return null;
    } catch (e) {
      console.warn("o2p capture failed", e);
      return null;
    }
  }

  window.__o2pCapture = { capture };
})();
