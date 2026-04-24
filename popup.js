document.getElementById('convertBtn').onclick = async () => {
  const btn = document.getElementById('convertBtn');
  const status = document.getElementById('status');
  
  const options = {
    removeAds: document.getElementById('removeAds').checked,
    removeBlank: document.getElementById('removeBlank').checked,
    removeNav: document.getElementById('removeNav').checked,
    pageSize: document.getElementById('pageSize').value,
    orientation: document.getElementById('orientation').value
  };
  
  btn.disabled = true;
  status.textContent = 'Converting...';
  status.className = '';
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['html2pdf.bundle.min.js'] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    
    const result = await chrome.tabs.sendMessage(tab.id, { action: 'convertToPDF', options });
    
    status.textContent = result?.success ? 'Done!' : (result?.error || 'Failed');
    if (!result?.success) status.className = 'error';
  } catch (e) {
    status.textContent = e.message;
    status.className = 'error';
  } finally {
    btn.disabled = false;
  }
};
