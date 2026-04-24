const PLATFORM_URLS = {
  chatgpt: 'https://chatgpt.com/?q=',
  claude: 'https://claude.ai/new?q=',
  gemini: 'https://gemini.google.com/app?q='
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'openPrompt') {
    const { platform, text } = request;
    const baseUrl = PLATFORM_URLS[platform];
    if (!baseUrl) return;
    
    const url = baseUrl + encodeURIComponent(text);
    chrome.tabs.create({ url });
    sendResponse({ success: true });
  }
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'o2p-chatgpt',
    title: 'Send to ChatGPT',
    contexts: ['selection']
  });
  chrome.contextMenus.create({
    id: 'o2p-claude',
    title: 'Send to Claude',
    contexts: ['selection']
  });
  chrome.contextMenus.create({
    id: 'o2p-gemini',
    title: 'Send to Gemini',
    contexts: ['selection']
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  const platformMap = {
    'o2p-chatgpt': 'chatgpt',
    'o2p-claude': 'claude',
    'o2p-gemini': 'gemini'
  };
  const platform = platformMap[info.menuItemId];
  if (platform && info.selectionText) {
    const url = PLATFORM_URLS[platform] + encodeURIComponent(info.selectionText);
    chrome.tabs.create({ url });
  }
});
