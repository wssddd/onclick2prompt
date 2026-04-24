(() => {
  let floatBtn = null;
  let selectedText = '';

  function createFloatButton() {
    const btn = document.createElement('div');
    btn.id = 'o2p-float-btn';
    btn.innerHTML = `
      <div class="o2p-icon">✨</div>
      <div class="o2p-menu">
        <div class="o2p-item" data-platform="chatgpt">
          <span class="o2p-logo">💬</span> ChatGPT
        </div>
        <div class="o2p-item" data-platform="claude">
          <span class="o2p-logo">🤖</span> Claude
        </div>
        <div class="o2p-item" data-platform="gemini">
          <span class="o2p-logo">✦</span> Gemini
        </div>
      </div>
    `;
    document.body.appendChild(btn);

    btn.querySelector('.o2p-icon').addEventListener('click', (e) => {
      e.stopPropagation();
      btn.classList.toggle('o2p-open');
    });

    btn.querySelectorAll('.o2p-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const platform = item.dataset.platform;
        sendToAI(platform, selectedText);
        hideButton();
      });
    });

    return btn;
  }

  function showButton(x, y) {
    if (!floatBtn) floatBtn = createFloatButton();
    floatBtn.style.left = `${x}px`;
    floatBtn.style.top = `${y}px`;
    floatBtn.classList.add('o2p-visible');
    floatBtn.classList.remove('o2p-open');
  }

  function hideButton() {
    if (floatBtn) {
      floatBtn.classList.remove('o2p-visible');
      floatBtn.classList.remove('o2p-open');
    }
  }

  function sendToAI(platform, text) {
    chrome.runtime.sendMessage({
      action: 'openPrompt',
      platform,
      text
    });
  }

  document.addEventListener('mouseup', (e) => {
    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel.toString().trim();
      
      if (text.length > 0 && text.length < 10000) {
        selectedText = text;
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const x = rect.right + window.scrollX + 8;
        const y = rect.top + window.scrollY - 4;
        showButton(x, y);
      } else {
        hideButton();
      }
    }, 10);
  });

  document.addEventListener('mousedown', (e) => {
    if (floatBtn && !floatBtn.contains(e.target)) {
      hideButton();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideButton();
  });
})();
