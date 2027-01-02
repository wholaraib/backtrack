# Backtrack for AI chats

Backtrack is a free Chrome extension that adds bookmarks to your ChatGPT, Claude and Gemini chats. When you're reading a long answer and something raises a question, mark that line, ask your follow-up, and then jump straight back to where you left off with one click instead of scrolling to find it. You can mark as many lines as you like, give them your own names, search them, and open any of them from one list that covers all your chats on all three sites. Your marks stay in your browser, and nothing is sent anywhere.

## Install (Chrome, Edge, Brave, Arc)

**[Add Backtrack from the Chrome Web Store](https://chromewebstore.google.com/detail/backtrack-for-ai-chats/gklailngghplkdeligcaialfijlckpld)**, then refresh any chat tabs that were already open.

To run it from the source code instead:

1. Download this repo and keep the folder somewhere permanent.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `backtrack` folder.
4. Refresh any chat tabs that were already open.

## Use

| Do this | What happens |
| --- | --- |
| Hover a paragraph, click the bookmark beside it | Marks that paragraph |
| Hover a paragraph, click the question bubble | Marks it and writes a question about it in the message box |
| Select text, click **Mark** (Alt/Option+M) | Marks the spot only |
| Select text, click **Ask about this** | Marks the spot and writes a question about it: "What is …?" for a short term, "Explain this: …" for anything longer |
| Alt/Option+M with nothing selected | Marks the paragraph you are reading |
| **Back to …** (Alt/Option+B) | Goes to the mark it names. Press again for the one before it |
| **Return**, after going back | Puts you back where you were |
| Click the number beside **Back** | Opens the list of marks |
| **All chats** in that list | Shows your marks from every chat, on all three sites. Click one to open its chat at that line; Cmd/Ctrl-click opens it in a new tab |
| Type in **Search your marks** | Finds marks by chat name, section title or text |
| Click a mark in the list, or its marker beside the scrollbar | Goes there |
| Click the pencil next to a mark | Gives it your own name. Enter saves, Esc cancels, and clearing the name brings the original title back |
| Click ✕ next to a mark, or **Clear all** | Removes it. Marks are never removed any other way |

A solid marker is a mark you haven't gone back to yet; a hollow one is a mark you have. The buttons beside paragraphs hide when the window is too narrow to fit them. In a chat without marks, a small **All chats** button opens the list.

Marks and the names of the chats they're in are saved in your browser (`chrome.storage.local`). Nothing is sent anywhere, and they don't sync to your other computers. See the [privacy policy](PRIVACY.md).

## Code

- `anchor.js`: saves a mark as text plus its surroundings, and finds it again
- `content.js`: marks, nesting, jumping back, storage, page navigation
- `ui.js`: the floating controls, in a shadow root
- `page.css`: highlight colours

The only site-specific code is `USER_MESSAGE` and `CONVERSATION` at the top of `content.js`. If nesting goes flat after a site redesign, update `USER_MESSAGE`. If marks stop being saved, update `CONVERSATION`.

## License

[MIT](LICENSE)
