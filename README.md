# Backtrack for AI chats

Mark the line where a doubt came up, go ask about it, then jump straight back. Works on chatgpt.com, claude.ai and gemini.google.com.

## Install (Chrome, Edge, Brave, Arc)

1. Unzip this folder somewhere permanent.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `backtrack` folder.
4. Refresh any chat tabs that were already open.

## Use

| Do this | What happens |
| --- | --- |
| Select text, click **Ask about this** | Marks the spot and quotes it in the message box |
| Select text, click **Mark** (Alt/Option+M) | Marks the spot only |
| Alt/Option+M with nothing selected | Marks the paragraph you are reading |
| **Back** (Alt/Option+B) | Goes to your latest mark. Press again for the one before it |
| Click a mark in the list | Goes there |
| Click ✕ next to a mark, or **Clear all** | Removes it. Marks are never removed any other way |

Marks are saved per chat in your browser (`chrome.storage.local`). Nothing is sent anywhere.

## Code

- `anchor.js`: saves a mark as text plus its surroundings, and finds it again
- `content.js`: marks, nesting, jumping back, storage, page navigation
- `ui.js`: the floating controls, in a shadow root
- `page.css`: highlight colours

The only site-specific code is `USER_MESSAGE` and `CONVERSATION` at the top of `content.js`. If nesting goes flat after a site redesign, update `USER_MESSAGE`. If marks stop being saved, update `CONVERSATION`.
