chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'convertToPDF') {
    convertToPDF(request.options).then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
    return true;
  }
});

async function convertToPDF(opt) {
  if (typeof html2pdf === 'undefined') throw new Error('html2pdf not loaded');
  
  // Validate options
  const validPageSizes = ['a4', 'letter', 'legal'];
  const validOrientations = ['portrait', 'landscape'];
  const pageSize = validPageSizes.includes(opt.pageSize) ? opt.pageSize : 'a4';
  const orientation = validOrientations.includes(opt.orientation) ? opt.orientation : 'portrait';
  
  const clone = document.body.cloneNode(true);
  
  // Remove scripts to prevent execution
  clone.querySelectorAll('script').forEach(el => el.remove());
  
  // Remove unwanted elements
  const removeSelectors = [];
  if (opt.removeAds) {
    removeSelectors.push('[class*="ad"]', '[id*="ad"]', 'iframe', '[class*="banner"]', '[class*="sponsor"]', '[class*="promo"]');
  }
  if (opt.removeNav) {
    removeSelectors.push('header', 'nav', 'footer', '[class*="sidebar"]', '[role="navigation"]', '[role="banner"]');
  }
  if (removeSelectors.length) {
    removeSelectors.forEach(s => { try { clone.querySelectorAll(s).forEach(el => el.remove()); } catch(e) {} });
  }
  
  // Reduce blank
  if (opt.removeBlank) {
    clone.querySelectorAll('[style*="display:none"], [style*="display: none"], .hidden').forEach(el => el.remove());
  }
  
  const filename = (document.title || 'page').replace(/[^a-z0-9]/gi, '_').slice(0, 50) + '.pdf';
  
  await html2pdf().set({
    margin: 5,
    filename,
    image: { type: 'jpeg', quality: 0.8 },
    html2canvas: { scale: 1, useCORS: true, logging: false },
    jsPDF: { unit: 'mm', format: pageSize, orientation: orientation }
  }).from(clone).save();
  
  return { success: true };
}
