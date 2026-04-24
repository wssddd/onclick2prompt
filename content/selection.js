// onclick2prompt content script (Phase 1).
// Detects text selections and shows a floating Claude-style menu.
// Actions: ChatGPT | Claude | Gemini | Save | Save + Send.

(() => {
  if (window.__o2pInstalled) return;
  window.__o2pInstalled = true;

  const MAX_LEN = 10000;
  const ICON_BOX = "M4 4h10v10H4z";

  let host = null;     // shadow host
  let root = null;     // shadow root
  let wrap = null;     // .o2p-wrap element
  let selectedText = "";
  let selectedRect = null;
  let openMenu = false;
  let toastTimer = null;

  function buildUi() {
    host = document.createElement("div");
    host.id = "o2p-host";
    host.style.cssText =
      "all:initial;position:absolute;top:0;left:0;z-index:2147483647;";
    root = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = CSS;
    root.appendChild(style);

    wrap = document.createElement("div");
    wrap.className = "o2p-wrap";
    wrap.innerHTML = TEMPLATE;
    root.appendChild(wrap);

    document.documentElement.appendChild(host);

    wrap.querySelector(".o2p-pill").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(!openMenu);
    });

    wrap.querySelectorAll("[data-act]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const act = el.dataset.act;
        handleAction(act);
      });
    });
  }

  function toggleMenu(on) {
    openMenu = on;
    wrap.classList.toggle("o2p-open", openMenu);
  }

  function showAt(rect) {
    if (!host) buildUi();
    const x = rect.right + window.scrollX + 6;
    const y = rect.top + window.scrollY - 4;
    const maxX = window.scrollX + document.documentElement.clientWidth - 200;
    host.style.left = Math.min(x, maxX) + "px";
    host.style.top = y + "px";
    wrap.classList.add("o2p-visible");
  }

  function hide() {
    if (!wrap) return;
    wrap.classList.remove("o2p-visible");
    wrap.classList.remove("o2p-open");
    openMenu = false;
  }

  function toast(msg, kind = "ok") {
    if (!host) buildUi();
    const t = wrap.querySelector(".o2p-toast");
    t.textContent = msg;
    t.dataset.kind = kind;
    t.classList.add("o2p-toast-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("o2p-toast-show"), 2200);
  }

  async function handleAction(act) {
    if (!selectedText) return;
    const payload = {
      text: selectedText,
      sourceUrl: location.href,
      sourceTitle: document.title,
    };

    if (act === "save" || act === "save-send") {
      // Try to capture a thumbnail (never blocks save).
      let thumb = null;
      try {
        if (window.__o2pCapture?.capture) {
          thumb = await window.__o2pCapture.capture();
        }
      } catch (e) { /* ignore */ }

      chrome.runtime.sendMessage(
        {
          action: "save", // ACT.SAVE — content scripts are classic scripts; keep string literals
          ...payload,
          thumb,
          // "default" tells the SW to look up the user's defaultPlatform setting.
          alsoSend: act === "save-send" ? "default" : null,
        },
        (resp) => {
          if (chrome.runtime.lastError || !resp || !resp.ok) {
            toast("Save failed", "err");
          } else if (resp.sentTo) {
            toast(`Saved · sent to ${resp.sentTo}`);
          } else {
            toast(thumb ? "Saved with thumbnail" : "Saved");
          }
        }
      );
      hide();
      return;
    }

    // platform send
    chrome.runtime.sendMessage({ action: "send", platform: act, ...payload });
    hide();
  }

  // Selection watcher
  document.addEventListener("mouseup", () => {
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return hide();
      const text = sel.toString().trim();
      if (!text || text.length > MAX_LEN) return hide();
      // Ignore selections inside our own shadow host
      const node = sel.anchorNode;
      if (node && host && host.contains(node)) return;
      selectedText = text;
      const range = sel.getRangeAt(0);
      selectedRect = range.getBoundingClientRect();
      showAt(selectedRect);
    }, 10);
  });

  document.addEventListener("mousedown", (e) => {
    if (!host) return;
    if (!host.contains(e.target)) hide();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });

  // Runtime messages (e.g., keyboard save triggered from service worker)
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.action === "requestSelection") {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : "";
      sendResponse({
        text,
        sourceUrl: location.href,
        sourceTitle: document.title,
      });
      return true;
    }
    if (msg && msg.action === "toast") {
      toast(msg.message || "", msg.kind || "ok");
      sendResponse({ ok: true });
      return true;
    }
    if (msg && msg.action === "captureThumb") {
      (async () => {
        try {
          const thumb = window.__o2pCapture?.capture
            ? await window.__o2pCapture.capture()
            : null;
          sendResponse({ ok: true, thumb });
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
      })();
      return true;
    }
  });

  // --- Templates (kept inside the script for shadow DOM isolation) -------

  const CSS = `
:host, .o2p-wrap, .o2p-wrap * { all: unset; box-sizing: border-box; }
.o2p-wrap {
  position: relative;
  display: none;
  font-family: "Styrene A", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: #1F1B16;
  line-height: 1.4;
}
.o2p-wrap.o2p-visible { display: block; }
.o2p-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 8px;
  background: #FFFDF8;
  border: 1px solid #E3DCCF;
  border-radius: 999px;
  box-shadow: 0 1px 2px rgba(31,27,22,.06), 0 4px 12px rgba(31,27,22,.06);
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  letter-spacing: .01em;
  transition: transform .1s ease;
}
.o2p-pill:hover { transform: translateY(-1px); }
.o2p-dot {
  width: 6px; height: 6px; border-radius: 50%;
  background: #D97757;
  box-shadow: 0 0 0 2px rgba(217,119,87,.18);
}
.o2p-label { font-weight: 500; color: #1F1B16; }
.o2p-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 180px;
  background: #FFFDF8;
  border: 1px solid #E3DCCF;
  border-radius: 10px;
  box-shadow: 0 1px 2px rgba(31,27,22,.04), 0 12px 32px rgba(31,27,22,.10);
  padding: 4px;
  display: none;
}
.o2p-wrap.o2p-open .o2p-menu { display: block; }
.o2p-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
  color: #1F1B16;
  cursor: pointer;
  user-select: none;
}
.o2p-item:hover { background: #EFE9DE; }
.o2p-item .o2p-g {
  width: 14px; height: 14px; display: inline-flex;
  align-items: center; justify-content: center;
  color: #5C554C;
}
.o2p-sep { height: 1px; background: #E3DCCF; margin: 4px 2px; }
.o2p-item-primary { color: #1F1B16; font-weight: 500; }
.o2p-item-primary .o2p-g { color: #D97757; }
.o2p-toast {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%) translateY(8px);
  background: #1F1B16;
  color: #FFFDF8;
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 12.5px;
  opacity: 0;
  pointer-events: none;
  transition: opacity .15s ease, transform .15s ease;
  z-index: 2147483647;
  font-family: "Styrene A", "Inter", system-ui, sans-serif;
  box-shadow: 0 6px 16px rgba(0,0,0,.24);
}
.o2p-toast[data-kind="err"] { background: #9B3B2E; }
.o2p-toast.o2p-toast-show {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}
`;

  const TEMPLATE = `
<div class="o2p-pill" role="button" aria-label="onclick2prompt">
  <span class="o2p-dot"></span>
  <span class="o2p-label">Prompt</span>
</div>
<div class="o2p-menu" role="menu">
  <div class="o2p-item" data-act="chatgpt"><span class="o2p-g">${glyph("chat")}</span>Send to ChatGPT</div>
  <div class="o2p-item" data-act="claude"><span class="o2p-g">${glyph("claude")}</span>Send to Claude</div>
  <div class="o2p-item" data-act="gemini"><span class="o2p-g">${glyph("spark")}</span>Send to Gemini</div>
  <div class="o2p-sep"></div>
  <div class="o2p-item o2p-item-primary" data-act="save"><span class="o2p-g">${glyph("save")}</span>Save to library</div>
  <div class="o2p-item" data-act="save-send"><span class="o2p-g">${glyph("send")}</span>Save &amp; send</div>
</div>
<div class="o2p-toast" role="status"></div>
`;

  function glyph(name) {
    const common = 'width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
    switch (name) {
      case "chat":
        return `<svg ${common}><path d="M3 4h10v7H7l-3 3v-3H3z"/></svg>`;
      case "claude":
        return `<svg ${common}><path d="M4 12c1.8-6 6.2-6 8 0"/><circle cx="8" cy="7" r="1.2"/></svg>`;
      case "spark":
        return `<svg ${common}><path d="M8 2v4M8 10v4M2 8h4M10 8h4"/></svg>`;
      case "save":
        return `<svg ${common}><path d="M3 3h8l2 2v8H3z"/><path d="M6 3v4h4V3"/></svg>`;
      case "send":
        return `<svg ${common}><path d="M14 2L2 7l5 2 2 5z"/></svg>`;
    }
    return "";
  }
})();
