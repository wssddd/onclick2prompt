# Web to PDF - Chrome Extension

A lightweight Chrome extension that converts web pages to clean PDF files. Removes ads, navigation, and unnecessary blank spaces for better print output.

## Features

- **Remove Ads** - Strips ad containers, banners, iframes, sponsored content
- **Remove Navigation** - Removes header, footer, sidebar, nav menus
- **Reduce Blanks** - Cleans up hidden elements and excessive whitespace
- **Page Settings** - A4/Letter size, Portrait/Landscape orientation

## Installation

### From Source (Developer Mode)

1. Clone or download this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top right)
4. Click **Load unpacked**
5. Select the `chrome-extension-js2pdf` folder

### Build Package

```bash
npm run package
```

This creates `web-to-pdf-v1.0.0.zip` for distribution.

## Usage

1. Navigate to any web page you want to convert
2. Click the **Web to PDF** extension icon in toolbar
3. Select options:
   - ✅ Remove ads
   - ✅ Reduce blanks
   - ✅ Remove nav/header
   - Page size (A4 / Letter)
   - Orientation (Portrait / Landscape)
4. Click **Convert to PDF**
5. PDF downloads automatically

## Files

| File | Description |
|------|-------------|
| `manifest.json` | Chrome extension manifest (MV3) |
| `popup.html` | Extension popup UI |
| `popup.js` | Popup logic and script injection |
| `content.js` | PDF conversion logic |
| `html2pdf.bundle.min.js` | html2pdf.js library (v0.14.0) |
| `icons/` | Extension icons (16/48/128px) |

## Dependencies

- [html2pdf.js](https://github.com/eKoopmans/html2pdf.js) v0.14.0 - Client-side HTML to PDF conversion
  - Includes: html2canvas, jsPDF, DOMPurify

## Permissions

- `activeTab` - Access current tab for conversion
- `scripting` - Inject conversion scripts

## License

MIT
