# onclick2prompt

Chrome extension to select text on any webpage and send it as a prompt to **ChatGPT**, **Claude**, or **Gemini** with one click.

## Features

- ✨ **Floating button** - Appears near selected text
- 🖱️ **Right-click menu** - "Send to ChatGPT/Claude/Gemini"
- 💬 **3 AI platforms** - ChatGPT, Claude, Gemini
- 🪶 **Lightweight** - Zero dependencies, minimal permissions
- ⚡ **Instant** - Opens AI platform with prompt pre-filled via URL param

## Installation

1. Open Chrome → `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this folder

## Usage

### Method 1: Floating Button
1. Select any text on a webpage
2. Click the ✨ icon that appears next to your selection
3. Choose ChatGPT, Claude, or Gemini
4. New tab opens with your prompt pre-filled

### Method 2: Right-Click Menu
1. Select text
2. Right-click → "Send to ChatGPT / Claude / Gemini"

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Extension manifest (MV3) |
| `background.js` | Service worker, handles routing & context menu |
| `content.js` | Detects text selection, shows floating button |
| `content.css` | Styles for floating button |
| `popup.html` | Extension popup (usage info) |
| `icons/` | 16/48/128 PNG icons |

## Permissions

- `storage` - For future settings
- `contextMenus` - Right-click menu integration
- `tabs` - Open new tabs with prompts
- Host access: ChatGPT, Claude, Gemini

## License

MIT
