/* Marks, the trail between them, and getting you back. */
(() => {
  const { anchor: A, createUI } = Backtrack;

  // Only used to draw nesting. If a site renames these, marks and "Back" still work; the list is just flat.
  const USER_MESSAGE =
    '[data-message-role="user"], [data-message-author-role="user"], [data-testid="user-message"], [data-cds="UserMessage"], user-query';
  const REPLY = '[data-message-role="assistant"], [data-message-author-role="assistant"], [data-is-streaming], model-response';
  // Wrappers that usually stay in the page after a long chat unloads the message inside them.
  const TURN = ['data-turn-id', 'data-message-id', 'data-testid', 'id'];
  // Claude gives messages no id, but labels each one "Message 5 of 34".
  const NUMBERED = '[role="article"][aria-label], article[aria-label]';
  const CONVERSATION = /\/(?:c|chat|app|gem\/[\w-]+)\/[\w-]{8,}/;
  const SITES = { 'chatgpt.com': 'ChatGPT', 'claude.ai': 'Claude', 'gemini.google.com': 'Gemini' };
  const SIGN_IN = /^\/(login|auth|signin)/;
  const BLOCK = 'p, li, pre, blockquote, td, th, h1, h2, h3, h4, h5, h6';
  const MEDIA = 'img, svg, canvas, video, iframe';
  const READ_LINE = 0.3; // marks land 30% down the screen

  let marks = []; // oldest first: { id, parent, name, title, label, anchor, spot, at, visited }. Only the user removes them.
  let undecided = new Set(); // ids of marks carried over from a new chat, until we know they belong to this one
  let lastVisited = null; // id of the mark you were last taken to
  let path = location.pathname;
  let panelOpen = false;
  let allTab = false; // is the list showing every chat, or just this one?
  let allOpen = false; // the list, in a chat without marks. Not remembered: it only opens when you ask.
  const saved = new Map(); // storage key -> marks, for every chat
  const names = new Map(); // storage key -> chat name, for every chat with marks
  let nameAfter = 0; // until then, the page may still have the previous chat's title
  let trip = 0; // bumped to cancel a jump in progress
  let tripStart = 0;
  const ranges = new Map(); // mark id -> live Range
  let scroller = null; // the element that scrolls the chat, as of the last drawRail

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const keyFor = (p) => `bt:${location.host}${p}`;
  const byId = (id) => marks.find((m) => m.id === id);

  /* ---------- storage ---------- */

  async function read(k) {
    try { return (await chrome.storage.local.get(k))[k]; } catch { return undefined; }
  }
  function write(k, v) {
    // Throws once the extension is reloaded under an open tab; the page just needs a refresh.
    try {
      return v && v.length !== 0 ? chrome.storage.local.set({ [k]: v }) : chrome.storage.local.remove(k);
    } catch { ui.toast('Backtrack was updated. Refresh this page to keep saving marks.'); }
  }
  const saveable = () => marks.filter((m) => !undecided.has(m.id));
  function commit() {
    if (CONVERSATION.test(path)) write(keyFor(path), saveable());
    saveName();
    render();
  }

  /** What this chat is called, or null if the site hasn't said. */
  function chatName() {
    const tidy = (s) => s.replace(/\s+/g, ' ').trim().replace(/^ChatGPT\s*[-–—|]\s*|\s*[-–—|]\s*(ChatGPT|Claude(\.ai)?|(Google )?Gemini)$/gi, '');
    const isName = (s) => !!s && !/^(chatgpt|claude(\.ai)?|(google )?gemini|new chat|untitled)$/i.test(s);
    const title = tidy(document.title);
    if (isName(title)) return title.slice(0, 120);
    // Otherwise, the link to this chat in the sidebar.
    const link = [...document.querySelectorAll('a[href]')].find((a) => a.pathname === path && a.host === location.host && isName(tidy(a.textContent)));
    return link ? tidy(link.textContent).slice(0, 120) : null;
  }
  function saveName() {
    const k = keyFor(path);
    if (!CONVERSATION.test(path) || path !== location.pathname || undecided.size || Date.now() < nameAfter) return;
    if (!marks.length) { if (names.has(k)) write(`bt-chat:${k}`); return; }
    const name = chatName();
    if (name && name !== names.get(k)) { names.set(k, name); write(`bt-chat:${k}`, name); }
  }

  /** Keep `saved` and `names` in step with storage. */
  function noteChange(k, v) {
    const [map, key] = k.startsWith('bt:') ? [saved, k] : k.startsWith('bt-chat:') ? [names, k.slice(8)] : [];
    if (!map) return false;
    if (v?.length) map.set(key, v); else map.delete(key);
    return true;
  }

  /* ---------- drawing ---------- */

  function treeRows() {
    const rows = [];
    const open = new Set(marks.map((m) => m.id));
    const visit = (parent, depth) => {
      for (const m of marks) {
        if ((open.has(m.parent) ? m.parent : null) !== parent) continue;
        rows.push({ id: m.id, name: m.name, title: m.title, label: m.label, depth, visited: !!m.visited });
        visit(m.id, depth + 1);
      }
    };
    visit(null, 0);
    return rows;
  }

  function render() {
    refreshRanges();
    ui.syncTheme();
    drawList();
    drawRail();
  }
  function drawList() {
    ui.render({ rows: treeRows(), next: nextBack(), open: marks.length ? panelOpen : allOpen, all: allTab, chats: allChats() });
  }

  /** Every chat with marks: this one first, then the most recently marked. */
  function allChats() {
    if (SIGN_IN.test(path)) return [];
    const mine = keyFor(path);
    const chats = [...saved].filter(([k]) => k !== mine).reverse().map(([k, list]) => {
      const where = k.slice(3);
      const host = where.slice(0, where.indexOf('/'));
      return {
        key: k, marks: list, name: names.get(k), site: SITES[host] || host, at: Math.max(...list.map((m) => m.at || 0)),
        url: (host === location.host ? location.origin : `https://${host}`) + where.slice(host.length),
      };
    }).sort((a, b) => b.at - a.at);
    if (marks.length) chats.unshift({ key: mine, here: true, marks, name: names.get(mine), site: SITES[location.host] || location.host });
    return chats;
  }

  const viewOf = (el) => [el.scrollTop / el.scrollHeight, (el.scrollTop + el.clientHeight) / el.scrollHeight];

  /** How far down the chat a mark is, 0 to 1. Approximate while its message isn't loaded. */
  function depthOf(mark, el) {
    let rect = ranges.get(mark.id)?.getClientRects()[0];
    if (!rect) rect = messageOf(mark)?.getBoundingClientRect();
    if (!rect?.height) return mark.spot?.part;
    return (el.scrollTop + rect.top - boxOf(el).top) / el.scrollHeight;
  }

  /** The strip beside the scrollbar, with a marker for each mark. Also keeps the controls inside the chat. */
  function drawRail() {
    const el = scroller = chatScroller();
    const box = boxOf(el);
    const scrollbar = el === document.scrollingElement ? 0 : el.offsetWidth - el.clientWidth;
    ui.place(innerWidth - box.right + Math.max(scrollbar, 12) + 2);
    if (!marks.length || el.scrollHeight - el.clientHeight < 40) return ui.rail(null);
    const ticks = marks
      .map((m) => ({ id: m.id, label: m.name || m.label, visited: !!m.visited, at: depthOf(m, el) }))
      .filter((t) => t.at >= 0);
    ui.rail({ top: Math.max(box.top + 12, 100), bottom: box.bottom - 24, ticks });
    ui.view(...viewOf(el));
  }

  const isFresh = (m) => {
    const r = ranges.get(m.id);
    return r && r.startContainer.isConnected && A.strip(r.toString()).length === r.len;
  };

  /** Re-find any mark whose text was re-rendered, then repaint highlights. */
  function refreshRanges() {
    const stale = marks.filter((m) => !isFresh(m));
    if (stale.length) {
      const index = A.buildIndex();
      let moved = false;
      for (const m of stale) {
        const r = find(m, index);
        if (r) {
          r.len = A.strip(r.toString()).length;
          ranges.set(m.id, r);
          const old = m.spot;
          m.spot = spotOf(r);
          moved ||= String(old?.turns) !== String(m.spot.turns) || old?.no !== m.spot.no || m.title === undefined;
          if (m.title === undefined) m.title = titleOf(r);
        } else ranges.delete(m.id);
      }
      if (moved && CONVERSATION.test(path)) write(keyFor(path), saveable());
    }
    for (const id of ranges.keys()) if (!byId(id)) ranges.delete(id);
    CSS.highlights?.set('backtrack-mark', new Highlight(...ranges.values()));
  }

  function flash(range) {
    if (!CSS.highlights) return;
    const hl = new Highlight(range);
    hl.priority = 1;
    CSS.highlights.set('backtrack-flash', hl);
    setTimeout(() => {
      if (CSS.highlights.get('backtrack-flash') === hl) CSS.highlights.delete('backtrack-flash');
    }, 2000);
  }

  /* ---------- making marks ---------- */

  const parentElement = (n) => (n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement);

  function selectedRange() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed || !sel.toString().trim()) return null;
    const range = sel.getRangeAt(0);
    if (parentElement(range.commonAncestorContainer)?.closest(A.SKIP)) return null;
    return range;
  }

  /** With nothing selected, mark the paragraph being read: the one nearest the reading line. */
  function readingRange() {
    const box = composer()?.getBoundingClientRect();
    const x = box ? box.left + box.width / 2 : innerWidth / 2;
    for (let step = 0; step < 24; step++) {
      const y = innerHeight * READ_LINE + step * 14;
      const block = document.elementFromPoint(x, y)
        ?.closest(BLOCK);
      if (!block?.textContent.trim() || block.closest(A.SKIP)) continue;
      return rangeOf(block);
    }
    return null;
  }
  function rangeOf(block) {
    const range = document.createRange();
    range.selectNodeContents(block);
    return range;
  }

  /** The section heading above a spot, in the same message. Null when there isn't one. */
  function titleOf(range) {
    if (parentElement(range.startContainer).closest('h1, h2, h3, h4, h5, h6')) return null;
    const message = wrappersOf(range.startContainer, scrollerOf(range.startContainer)).at(-1);
    const heading = [...(message?.querySelectorAll('h1, h2, h3, h4, h5, h6') || [])].findLast((h) => {
      const r = h.getBoundingClientRect(); // sites add hidden "ChatGPT said" headings for screen readers
      return range.comparePoint(h, 0) < 0 && r.width > 2 && r.height > 2;
    });
    return heading?.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) || null;
  }

  /** When its text leaves the page, a range stays "connected" but collapses onto what's left. */
  const isLive = (range) => !!range && !range.collapsed && range.startContainer.isConnected;

  /** "Message 5 of 34" -> { no: 5, total: 34 }. Any language will do: the smaller number is the position. */
  function numberOf(n) {
    const found = n.matches(NUMBERED) && n.getAttribute('aria-label').match(/\d+/g);
    if (found?.length !== 2) return null;
    const [no, total] = found.map(Number).sort((a, b) => a - b);
    return no > 0 ? { no, total } : null;
  }
  const numbered = (root = document) =>
    [...root.querySelectorAll(NUMBERED)].map((n) => ({ n, ...numberOf(n) })).filter((m) => m.no);

  /** Does this hold several messages, rather than being one or part of one? */
  const isWholeChat = (n) => {
    if (numbered(n).length > 1) return true;
    const questions = n.querySelectorAll(USER_MESSAGE).length;
    return questions > 1 || (questions === 1 && !!n.querySelector(REPLY));
  };

  /** The elements around a spot, innermost first, stopping short of the whole chat. */
  function wrappersOf(node, scroller) {
    const list = [];
    for (let n = parentElement(node); n && n !== scroller && n !== document.body; n = n.parentElement) {
      if (isWholeChat(n)) break;
      list.push(n);
      if (numberOf(n)) break; // that's the whole message
    }
    return list;
  }

  /** Selectors that pick out these elements, and will again after the page reloads. Best first. */
  function selectorsOf(wrappers) {
    const list = [];
    for (const attr of TURN) {
      for (const n of wrappers) {
        const value = n.getAttribute(attr);
        if (!value || value.length < 6 || /^(radix|[:_]r)/.test(value)) continue; // those change on every load
        if (!/\d/.test(value)) continue; // "user-message" says what it is, not which one
        const selector = `[${attr}="${CSS.escape(value)}"]`;
        if (document.querySelector(selector) === n) list.push(selector);
      }
    }
    return list;
  }

  /**
   * Roughly where a mark lives, for when its message isn't loaded: every wrapper that identifies it
   * (the inner ones unload with the message, the outer ones usually stay), and how far down it is.
   */
  function spotOf(range) {
    const el = scrollerOf(range.startContainer);
    const top = Math.round(el.scrollTop + range.getBoundingClientRect().top);
    const wrappers = wrappersOf(range.startContainer, el);
    const turns = selectorsOf(wrappers);
    const spot = { top, part: top / el.scrollHeight, turns };
    const number = wrappers.length && numberOf(wrappers.at(-1));
    if (number) spot.no = number.no;
    const message = messageOf({ spot })?.getBoundingClientRect();
    if (message?.height) spot.inside = (range.getBoundingClientRect().top - message.top) / message.height;
    return spot;
  }
  const turnsOf = (spot) =>
    (spot?.turns || (spot?.turn ? [spot.turn] : [])).filter((s) => /\d/.test(s)); // older versions saved shared names too
  const messageById = (mark) =>
    turnsOf(mark.spot).map((s) => document.querySelector(s)).find((n) => n && !isWholeChat(n)) || null;
  /**
   * The element holding a mark's message, if it's on the page. It may be empty while unloaded.
   * An id is certain; a number is a very good guess, since editing an earlier message can shift it.
   */
  function messageOf(mark) {
    return messageById(mark) || (mark.spot?.no && numbered().find((m) => m.no === mark.spot.no)?.n) || null;
  }
  const find = (mark, index) => A.locate(mark.anchor, index, { loose: true, within: messageOf(mark) });

  /** A mark is a child of the latest mark you haven't returned to that has one of your questions between them. */
  function findParent(range, spot) {
    const questions = [...document.querySelectorAll(USER_MESSAGE)];
    return marks.findLast((m) => {
      if (m.visited) return false; // you came back from that detour, so it's over
      const r = ranges.get(m.id);
      if (!r && m.spot?.no && spot.no) return m.spot.no < spot.no;
      if (!r) return !!m.spot && m.spot.top < spot.top && !turnsOf(m.spot).some((t) => spot.turns.includes(t));
      return questions.some((q) => r.comparePoint(q, 0) > 0 && range.comparePoint(q, 0) < 0);
    })?.id ?? null;
  }

  function addMark(range = selectedRange() || readingRange()) {
    const anchor = range && A.describe(range);
    if (!anchor) { ui.toast('Select some text in the chat to mark it.'); return null; }
    const label = range.toString().replace(/\s+/g, ' ').trim().slice(0, 240);
    refreshRanges();
    const same = marks.find((m) => ['exact', 'prefix', 'suffix'].every((k) => m.anchor[k] === anchor[k]));
    if (same) return same;
    const spot = spotOf(range);
    const mark = { id: crypto.randomUUID(), parent: findParent(range, spot), title: titleOf(range), label, anchor, spot, at: Date.now() };
    marks = [...marks, mark];
    commit();
    return mark;
  }

  /* ---------- the message box ---------- */

  function composer() {
    return [...document.querySelectorAll('[contenteditable="true"], textarea')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 150 && r.height > 10; })
      .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  }

  /** A question you can send as it is, or keep typing after. */
  function questionAbout(label) {
    const isTerm = label.split(' ').length <= 4 && !/[.,:;!?]$/.test(label);
    if (isTerm) return `What is "${label}"? `;
    const quote = label.length > 200 ? `${label.slice(0, 200).trimEnd()}…` : label.replace(/[:;,]$/, '');
    return `Explain this: "${quote}" `;
  }

  function quoteIntoComposer(label) {
    const box = composer();
    if (!box) return;
    box.focus();
    let draft;
    if (box.tagName === 'TEXTAREA') {
      draft = box.value;
      box.setSelectionRange(draft.length, draft.length);
    } else {
      draft = box.textContent;
      const sel = getSelection();
      sel.selectAllChildren(box);
      sel.collapseToEnd();
    }
    // execCommand is deprecated but is still the one call every rich editor treats as real typing.
    document.execCommand('insertText', false, (draft.trim() ? ' ' : '') + questionAbout(label));
  }

  /* ---------- going back ---------- */

  function scrollerOf(node) {
    let best = null;
    let most = 20;
    for (let el = node && parentElement(node); el; el = el.parentElement) {
      const extra = el.scrollHeight - el.clientHeight;
      if (extra > most && el.clientHeight > 150 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) {
        best = el;
        most = extra;
      }
    }
    return best || document.scrollingElement;
  }
  function chatScroller() {
    const box = composer()?.getBoundingClientRect();
    const el = scrollerOf(document.elementFromPoint(box ? box.left + box.width / 2 : innerWidth / 2, innerHeight * 0.4));
    return el === document.scrollingElement ? scrollerOf(document.querySelector(USER_MESSAGE)) : el;
  }
  /** The part of the window a scroller fills. The page's own scroller fills all of it. */
  function boxOf(el) {
    const r = el === document.scrollingElement ? null : el.getBoundingClientRect();
    return r && r.width > 300 ? r : { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth };
  }
  /**
   * ChatGPT holds a chat at the bottom until you scroll it yourself, undoing any jump within a few
   * milliseconds. A tiny wheel event (which scrolls nothing) tells it you're reading elsewhere. It
   * has to start inside the chat, as a real one would.
   */
  function letGo(el) {
    const box = boxOf(el);
    const at = document.elementFromPoint(box.left + box.width / 2, (box.top + box.bottom) / 2);
    (at && el.contains(at) ? at : el).dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }));
  }
  function scrollTo(el, top) {
    letGo(el);
    el.scrollTo({ top, behavior: 'instant' });
  }

  /**
   * Remember what's on screen, and return a function that puts it back. A scroll position alone
   * won't do: everything shifts as messages load.
   */
  function keepPlace(el) {
    const part = el.scrollTop / el.scrollHeight;
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 5;
    const box = boxOf(el);
    let seen = [];
    // The first point can fall in the gap between two messages, so try a few.
    for (let y = 0.4; y < 0.7 && !seen.length; y += 0.03) {
      const n = document.elementFromPoint(box.left + box.width / 2, innerHeight * y);
      if (n && n !== el && el.contains(n)) {
        seen = wrappersOf(n, el).map((w) => ({ n: w, at: w.getBoundingClientRect().top, selector: selectorsOf([w])[0], no: numberOf(w)?.no }));
      }
    }
    const message = seen.find((s) => s.no);
    return async (me) => {
      if (message && !seen.some((s) => s.n.isConnected)) await goToNumber(message.no, me, el);
      for (let i = 0, still = 0; i < 30 && still < 4 && me === trip; i++) {
        for (const s of seen) if (!s.n.isConnected && s.selector) s.n = document.querySelector(s.selector) || s.n;
        if (message && !message.n.isConnected) message.n = numbered().find((m) => m.no === message.no)?.n || message.n;
        const s = seen.find((x) => x.n.isConnected);
        // Not on the page: get close, and it should load.
        if (!s && (atEnd || i % 10 === 0)) scrollTo(el, atEnd ? el.scrollHeight : part * el.scrollHeight);
        const off = s ? s.n.getBoundingClientRect().top - s.at : 0;
        if (Math.abs(off) > 2) { scrollTo(el, el.scrollTop + off); still = 0; } else if (s) still++;
        await sleep(50);
      }
    };
  }

  /** Is there an empty gap on screen where a message has yet to load? */
  function isBlank(el) {
    const box = boxOf(el);
    return [0.2, 0.45, 0.7].some((y) => {
      const at = document.elementFromPoint(box.left + box.width / 2, innerHeight * y);
      return at && el.contains(at) && !at.textContent.trim() && !at.closest(MEDIA) && !at.querySelector(MEDIA);
    });
  }

  /**
   * Wait for the mark's text to appear. Gives up once nothing has changed for `quiet` ms and the
   * screen has no gaps, or after `max` ms. `aim` runs on every check, to hold a moving target.
   * While `loading` says so, it keeps waiting however quiet things are.
   */
  async function waitFor(mark, me, el, { quiet, max, aim, loading }) {
    const start = Date.now();
    let changed = start;
    let dirty = true;
    const watch = new MutationObserver((list) => {
      if (list.some((m) => m.target !== ui.host)) { changed = Date.now(); dirty = true; }
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    try {
      for (;;) {
        if (dirty) {
          dirty = false;
          const range = find(mark);
          if (range) return range;
        }
        if (me !== trip) return null;
        aim?.();
        await sleep(16);
        const now = Date.now();
        if (now - start > max || (now - changed > quiet && !isBlank(el) && !loading?.())) return find(mark);
      }
    } finally { watch.disconnect(); }
  }

  /**
   * Places in the chat holding room for messages that aren't loaded, as [top, bottom] on screen.
   * Either tall empty elements, or, where a site removes messages altogether, space nothing fills.
   */
  function gapsIn(el) {
    const gaps = [];
    const visit = (n) => {
      if (n.matches(A.SKIP)) return;
      const noBox = n !== el && getComputedStyle(n).display === 'contents';
      if (n.offsetHeight < 100 && !noBox) return;
      if (!n.textContent.trim()) {
        const r = n.getBoundingClientRect();
        if (r.height >= 100 && !n.matches(MEDIA) && !n.querySelector(MEDIA)) gaps.push([r.top, r.bottom]);
        return;
      }
      if (n.children.length && !noBox && n !== el && ![...n.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.data.trim())) {
        const r = n.getBoundingClientRect();
        let end = r.top;
        const kids = [...n.children].map((c) => c.getBoundingClientRect()).filter((c) => c.height);
        // A child without a box hides where its content is, so there's nothing to conclude.
        if (kids.length === n.children.length) {
          for (const k of [...kids.sort((a, b) => a.top - b.top), { top: r.bottom, bottom: r.bottom }]) {
            if (k.top - end > 300) gaps.push([end, k.top]);
            end = Math.max(end, k.bottom);
          }
        }
      }
      for (const child of n.children) visit(child);
    };
    visit(el);
    return gaps;
  }

  /** Hold a mark's message at the reading line until its text appears. */
  function waitInMessage(mark, me, el) {
    const aim = () => {
      // Messages loading above push this one away, so keep pulling it back.
      const message = messageOf(mark);
      if (!message) return;
      const r = message.getBoundingClientRect();
      const off = r.top + r.height * (mark.spot.inside || 0) - innerHeight * READ_LINE;
      if (Math.abs(off) > 3) scrollTo(el, el.scrollTop + off);
    };
    aim();
    const loading = () => messageOf(mark)?.textContent.trim() === '';
    return waitFor(mark, me, el, { quiet: 400, max: 3000, aim, loading });
  }

  /**
   * Where a site numbers its messages and removes the far ones, the numbers still on the page say
   * which way to go and about how far. Each step lands closer. True once the message is on the page.
   */
  async function goToNumber(no, me, el) {
    const giveUp = Date.now() + 8000;
    for (let stuck = 0; stuck < 3 && Date.now() < giveUp && me === trip;) {
      const list = numbered();
      if (!list.length) return false;
      if (list.some((m) => m.no === no)) return true;
      const base = el.scrollTop - boxOf(el).top; // from a place on screen to a distance down the chat
      const last = list.findLast((m) => m.no < no);
      const next = list.find((m) => m.no > no);
      const before = last ? { no: last.no, at: last.n.getBoundingClientRect().bottom + base } : { no: 0, at: 0 };
      const after = next ? { no: next.no, at: next.n.getBoundingClientRect().top + base }
        : { no: Math.max(list[0].total, no) + 1, at: el.scrollHeight };
      const share = (no - before.no - 0.5) / (after.no - before.no - 1);
      scrollTo(el, before.at + (after.at - before.at) * share - el.clientHeight / 2);
      const shown = () => numbered().map((m) => m.no).join();
      const was = list.map((m) => m.no).join();
      const start = Date.now();
      while (shown() === was && Date.now() - start < 500 && me === trip) await sleep(16);
      stuck = shown() === was ? stuck + 1 : 0;
      await sleep(16);
    }
    return false;
  }

  /**
   * Long chats unload messages that are off screen. Go to the mark's message if we can tell which it
   * is. If not, or if the text isn't there after all, try the unloaded places, nearest first.
   */
  async function hunt(mark, me) {
    const el = chatScroller();
    const goHome = keepPlace(el);
    const { spot } = mark;

    let giveUp = Date.now() + 15000;
    for (let tries = 0; tries < 3 && me === trip; tries++) {
      if (!messageOf(mark) && !(spot?.no && (await goToNumber(spot.no, me, el)))) break;
      const range = await waitInMessage(mark, me, el);
      if (range || me !== trip) return range;
      if (!messageOf(mark)) continue; // it was unloaded again on the way
      if (messageById(mark)) return null; // certainly the right message, so the text is gone
      giveUp = Date.now() + 5000; // the numbering may have shifted, so have a quick look around
      break;
    }
    if (me !== trip) return null;

    const step = innerHeight * 0.8;
    let tried = []; // distances down the chat
    let height = el.scrollHeight;
    while (Date.now() < giveUp) {
      const base = el.scrollTop - boxOf(el).top; // from a place on screen to a distance down the chat
      const goal = (spot?.part ?? 0.5) * el.scrollHeight;
      let best = null;
      for (const [top, bottom] of gapsIn(el)) {
        const [from, to] = [top + base, bottom + base];
        const start = Math.min(Math.max(goal, from), to);
        for (let i = 0, misses = 0; misses < 2; i++) {
          const y = start + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step;
          if (y < from || y > to) { misses++; continue; }
          misses = 0;
          if (tried.some((x) => Math.abs(x - y) < step / 2)) continue;
          if (best === null || Math.abs(y - goal) < Math.abs(best - goal)) best = y;
          break;
        }
      }
      if (best === null) {
        // Heights were guesses until messages loaded, so places may have moved since we looked.
        if (Math.abs(el.scrollHeight - height) < innerHeight) break;
        height = el.scrollHeight;
        tried = [];
        continue;
      }
      tried.push(best);
      scrollTo(el, best - el.clientHeight / 2);
      const range = await waitFor(mark, me, el, { quiet: 120, max: 1000 });
      if (range || me !== trip) return range;
    }
    // Some sites only fetch older messages, over the network, once you reach the top.
    for (let tallest = 0; el.scrollHeight > tallest + 50 && Date.now() < giveUp + 10000;) {
      tallest = el.scrollHeight;
      scrollTo(el, 60);
      await sleep(60);
      scrollTo(el, 0);
      const grown = () => el.scrollHeight > tallest + 50;
      const range = await waitFor(mark, me, el, { quiet: 300, max: 2500, loading: () => !grown() });
      if (range || me !== trip) return range;
    }
    await goHome(me);
    return null;
  }

  /** A short distance is easier to follow as movement. Anything further would only be a blur. */
  async function glide(range, me) {
    const rect = range.getClientRects()[0];
    const el = scrollerOf(range.startContainer);
    const from = el.scrollTop;
    const to = Math.min(Math.max(from + (rect?.top ?? 0) - innerHeight * READ_LINE, 0), el.scrollHeight - el.clientHeight);
    const far = Math.abs(to - from);
    if (!rect || far < 40 || far > innerHeight * 1.5 || document.hidden) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    for (let t = 0; t < 1 && me === trip;) {
      await new Promise(requestAnimationFrame);
      t = Math.min((performance.now() - start) / 180, 1);
      scrollTo(el, from + (to - from) * (1 - (1 - t) ** 3));
    }
  }

  async function jumpTo(mark) {
    const me = ++trip;
    tripStart = Date.now();
    CSS.highlights?.delete('backtrack-flash');
    // Most jumps land within a few frames. Only say something if this one is taking a while.
    const slow = setTimeout(() => { if (me === trip) ui.toast('Looking for that spot…', null, 120000); }, 500);
    const near = find(mark);
    const range = near || (await hunt(mark, me));
    clearTimeout(slow);
    if (me !== trip) { ui.hideToast(); return false; }
    if (!range) {
      // Says why, without including any of the chat.
      const { text } = A.buildIndex();
      const message = messageById(mark);
      console.info('[Backtrack] mark not found', {
        textOnPage: text.includes(A.strip(mark.anchor.exact)), length: mark.anchor.exact.length,
        messageOnPage: !!message, messageLoaded: !!message?.textContent.trim(),
        knownIds: turnsOf(mark.spot).length, number: mark.spot?.no, numbersOnPage: numbered().map((m) => m.no).join(),
      });
      ui.toast(message?.textContent.trim() ? "That text has changed. This is the message it was in."
        : message ? "That message hasn't loaded. Try again in a moment."
        : "Couldn't find that text. The message may have been edited or regenerated.");
      return false;
    }

    if (near) await glide(near, me);
    return new Promise((landed) => { hold(mark, range, me, landed); });
  }

  /**
   * Show the line at once, then keep it in place while messages around it load and shift, until it
   * has held still for a moment. Calls `landed` as soon as it's showing, so the next jump needn't wait.
   */
  async function hold(mark, range, me, landed, retry = true) {
    const wrappers = wrappersOf(range.startContainer, scrollerOf(range.startContainer));
    const start = Date.now();
    let moved = start;
    let flashed = null;
    while (Date.now() - start < 3000 && Date.now() - moved < 500 && me === trip) { // scrolling cancels: you're in charge again
      if (!isLive(range)) range = find(mark);
      // If its message just unloaded, head for the wrapper it left behind so that it loads again.
      const wrapper = range ? null : wrappers.find((n) => n.isConnected) || messageOf(mark);
      if (!range && !wrapper) break;
      const rect = range ? range.getClientRects()[0] : wrapper?.getBoundingClientRect();
      if (rect) {
        const off = rect.top - innerHeight * READ_LINE;
        const el = scrollerOf(range ? range.startContainer : wrapper);
        const was = el.scrollTop;
        if (Math.abs(off) > 3) scrollTo(el, was + off);
        if (Math.abs(el.scrollTop - was) > 1) moved = Date.now(); // it can't move further at the ends of a chat
      }
      if (!range || !rect) moved = Date.now();
      else if (range !== flashed) {
        if (!flashed) ui.hideToast();
        flash(range);
        flashed = range;
        landed(true);
      }
      await sleep(16);
    }
    if (me === trip && !isLive(range)) {
      const again = retry && (await hunt(mark, me));
      if (again) return hold(mark, again, me, landed, false);
      if (me === trip) ui.toast("Couldn't load that spot. Try again in a moment.");
    }
    landed(false); // does nothing if it already landed
  }

  /** The only way a single mark goes away. Returns an undo. */
  function removeMark(id) {
    const before = marks;
    const at = marks.findIndex((m) => m.id === id);
    const gone = marks[at];
    // If "Back" was stepping through from here, carry on from the same place.
    if (lastVisited === id) lastVisited = marks[at + 1]?.id ?? null;
    // Doubts opened under this one move up a level.
    marks = marks.filter((m) => m.id !== id).map((m) => (m.parent === id ? { ...m, parent: gone.parent } : m));
    commit();
    return () => { marks = before; commit(); };
  }

  /** Latest mark you haven't returned to yet. Once you've been to them all, keep cycling newest to oldest. */
  function nextBack() {
    const unvisited = marks.findLast((m) => !m.visited);
    if (unvisited) return unvisited;
    const at = marks.findIndex((m) => m.id === lastVisited);
    return at > 0 ? marks[at - 1] : marks.at(-1);
  }

  const setVisited = (id, visited) => {
    marks = marks.map((m) => (m.id === id ? { ...m, visited } : m));
  };

  async function goTo(id) {
    if (!byId(id) || !(await jumpTo(byId(id)))) return false;
    lastVisited = id;
    render();
    return true;
  }

  /** Open another chat at a mark. That page picks the note up in `load`. */
  async function openAt(chat, id, e) {
    if (e.type === 'auxclick' && e.button !== 1) return;
    const note = write(`bt-go:${chat.key}`, { id, at: Date.now() });
    // With a modifier or the middle button, the browser opens the link in a new tab by itself.
    if (!note || e.type === 'auxclick' || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    await note;
    location.assign(chat.url);
  }

  const gone = () => ui.toast("That chat didn't open. It may have been deleted, or belong to another account.", null, 8000);

  /** You came here from another chat's list: wait for this chat to load, then go to the mark. */
  async function arrive(id) {
    const me = ++trip;
    const at = path;
    let start = Date.now();
    let since = start;
    let height = -1;
    ui.toast('Opening your mark…', null, 120000);
    while (me === trip && at === location.pathname) {
      const now = Date.now();
      if (document.hidden) start = since = now; // opened in a background tab
      const loaded = document.querySelector(USER_MESSAGE) || numbered().length || find(byId(id));
      const was = height;
      height = loaded ? chatScroller().scrollHeight : -1;
      if (height !== was) since = now;
      if (loaded && (now - since > 400 || now - start > 8000)) { ui.hideToast(); return goTo(id); }
      if (!loaded && now - start > 20000) return gone();
      await sleep(100);
    }
    ui.hideToast();
    if (CONVERSATION.test(location.pathname) || SIGN_IN.test(location.pathname)) return;
    await sleep(900); // after onNavigate has tidied up
    gone();
  }

  /** Remove a mark from a chat that isn't open. Returns an undo. */
  function removeFrom(chat, id) {
    const parent = chat.marks.find((m) => m.id === id)?.parent ?? null;
    write(chat.key, chat.marks.filter((m) => m.id !== id).map((m) => (m.parent === id ? { ...m, parent } : m)));
    if (chat.marks.length === 1) write(`bt-chat:${chat.key}`);
    return () => { write(chat.key, chat.marks); if (chat.name) write(`bt-chat:${chat.key}`, chat.name); };
  }

  /** Your own name for a mark, here or in another chat. An empty one brings its title back. */
  function rename(chat, id, name) {
    const named = (list) => list.map((m) => (m.id === id ? { ...m, name: name || undefined } : m));
    if (chat) return write(chat.key, named(saved.get(chat.key) || []));
    marks = named(marks);
    commit();
  }

  let going = null; // the Back still on its way: { putBack }
  async function goBack() {
    const mark = nextBack();
    if (!mark) { ui.toast('No marks in this chat yet. Select some text to make one.'); return; }
    // Pressed again on the way? "Return" should still lead to where you started.
    const putBack = going?.putBack || keepPlace(chatScroller());
    const mine = going = { putBack };
    const startPath = path;
    const cameFrom = lastVisited;
    // Count it now, so that pressing again straight away goes to the mark before it.
    lastVisited = mark.id;
    setVisited(mark.id, true);
    const arrived = await jumpTo(mark);
    const overtaken = going !== mine;
    if (!overtaken) going = null;
    if (path !== startPath || !byId(mark.id) || overtaken) return;
    if (!arrived) {
      lastVisited = cameFrom;
      setVisited(mark.id, !!mark.visited);
      return;
    }
    commit();
    const left = marks.filter((m) => !m.visited).length;
    ui.toast(left ? `Back at your mark. ${left} more to go.` : 'Back at your mark.', {
      label: 'Return',
      run: () => {
        if (path !== startPath) return;
        const me = ++trip;
        lastVisited = cameFrom;
        setVisited(mark.id, !!mark.visited);
        commit();
        putBack(me);
      },
    });
  }

  /* ---------- wiring ---------- */

  const ui = createUI({
    ask: () => {
      const mark = addMark();
      ui.hidePill();
      if (mark) quoteIntoComposer(mark.label);
    },
    mark: () => { addMark(); ui.hidePill(); getSelection().removeAllRanges(); },
    askHovered: () => {
      const mark = hovered?.isConnected && addMark(rangeOf(hovered));
      leaveBlock();
      if (mark) quoteIntoComposer(mark.label);
    },
    markHovered: () => { if (hovered?.isConnected) addMark(rangeOf(hovered)); leaveBlock(); },
    back: goBack,
    go: goTo,
    open: openAt,
    rename,
    removeFrom: (chat, id) => ui.toast('Mark removed.', { label: 'Undo', run: removeFrom(chat, id) }),
    tab: (all) => { allTab = all; drawList(); },
    remove: (id) => ui.toast('Mark removed.', { label: 'Undo', run: removeMark(id) }),
    clear: () => {
      const before = marks;
      const was = path;
      marks = [];
      commit();
      ui.toast('All marks removed.', { label: 'Undo', run: () => { if (path === was) { marks = before; commit(); } } });
    },
    toggle: () => {
      if (marks.length) { panelOpen = !panelOpen; write('bt-ui', { panelOpen }); } else allOpen = !allOpen;
      render();
    },
  });

  const offerPill = () => setTimeout(() => {
    const range = selectedRange();
    if (!range) return ui.hidePill();
    const rects = range.getClientRects();
    const last = rects[rects.length - 1];
    if (last && last.bottom > 0 && last.top < innerHeight) { ui.syncTheme(); ui.showPill(last); }
  }, 10);
  document.addEventListener('mouseup', offerPill, true);
  document.addEventListener('keyup', (e) => { if (e.shiftKey || e.key === 'Shift') offerPill(); }, true);
  document.addEventListener('selectionchange', () => { if (getSelection().isCollapsed) ui.hidePill(); });

  /* Mark and Ask buttons beside the paragraph under the mouse. */
  let hovered = null;
  let leaving;
  function leaveBlock() {
    clearTimeout(leaving);
    leaving = hovered = null;
    ui.hideGutter();
  }
  function blockAt(node) {
    const block = node.closest?.(BLOCK);
    if (!block || block.closest(A.SKIP) || !block.textContent.trim()) return null;
    if (!scroller?.isConnected || scroller === document.scrollingElement) scroller = chatScroller();
    return scroller.contains(block) ? block : null;
  }
  document.addEventListener('mousemove', (e) => {
    if (e.target === ui.host) { clearTimeout(leaving); leaving = null; return; }
    const block = e.buttons || !getSelection().isCollapsed ? null : blockAt(e.target);
    if (!block) {
      // Leave time to cross the gap to the buttons.
      if (hovered) leaving ||= setTimeout(leaveBlock, 400);
      return;
    }
    clearTimeout(leaving);
    leaving = null;
    if (block === hovered) return;
    hovered = block;
    // Line up with the outside of a list or table, not the item inside it.
    let edge = block;
    for (let n = block; n && n !== scroller; n = n.parentElement) if (n.matches('ul, ol, table, blockquote')) edge = n;
    const line = rangeOf(block).getClientRects()[0] || block.getBoundingClientRect();
    ui.syncTheme();
    ui.showGutter(edge.getBoundingClientRect().left, line.top + line.height / 2, boxOf(scroller).left);
  }, { passive: true });

  let painting = false;
  document.addEventListener('scroll', (e) => {
    ui.hidePill();
    if (hovered) leaveBlock();
    if (painting || (e.target !== scroller && e.target !== document)) return;
    painting = true;
    requestAnimationFrame(() => { painting = false; ui.view(...viewOf(scroller || document.scrollingElement)); });
  }, { capture: true, passive: true });
  window.addEventListener('resize', () => { leaveBlock(); drawRail(); });

  // e.code, because Option+M types "µ" on a Mac.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') trip++;
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
    if (e.code !== 'KeyM' && e.code !== 'KeyB') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.code === 'KeyB') goBack();
    else if (addMark()) { ui.hidePill(); ui.toast('Marked.', null, 1500); }
  }, true);
  let lastWheel = 0;
  for (const type of ['wheel', 'touchmove']) {
    window.addEventListener(type, (e) => {
      if (!e.isTrusted) return; // that was letGo
      // Trackpads keep sending wheel events for a moment after you lift off; that isn't a cancel.
      const now = Date.now();
      const fresh = now - lastWheel > 200;
      lastWheel = now;
      if (fresh || now - tripStart > 1200) trip++;
    }, { capture: true, passive: true });
  }

  let pending;
  new MutationObserver(() => {
    if (!host().isConnected) document.documentElement.append(host());
    if (!marks.length || pending) return;
    pending = setTimeout(() => { pending = null; refreshRanges(); drawRail(); saveName(); }, 700);
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  function host() { return ui.host; }

  async function load() {
    const at = path;
    const stored = (await read(keyFor(at))) || [];
    if (at !== path) return;
    // By id, because 1.0.2 could save the same mark twice.
    marks = [...new Map([...stored, ...marks].map((m) => [m.id, m])).values()];
    render();
    const note = `bt-go:${keyFor(at)}`;
    const go = await read(note);
    if (!go) return;
    write(note);
    if (at === path && byId(go.id) && Date.now() - go.at < 300000) arrive(go.id);
  }

  /** These are single-page apps, so opening another chat is just a URL change. */
  async function onNavigate() {
    // A brand-new chat gets its real URL after the first message. Bring its marks along.
    const carried = CONVERSATION.test(path) ? [] : marks;
    lastVisited = null;
    allOpen = allTab = false;
    nameAfter = Date.now() + 2500;
    setTimeout(saveName, 2600);
    path = location.pathname;
    trip++;
    ui.hidePill();
    ui.hideToast();
    marks = carried;
    undecided = new Set(carried.map((m) => m.id));
    render();
    await load();
    if (undecided.size) await settle();
  }

  /**
   * Did the new chat get its URL, or did you open a different chat? If any carried mark's text is
   * here it's the same chat, so keep them all: the rest may just not be rendered yet.
   */
  async function settle() {
    const at = path;
    const giveUp = Date.now() + 10000;
    await sleep(1200); // let the previous page's text go away first
    while (at === path && undecided.size) {
      const index = A.buildIndex();
      if (marks.some((m) => undecided.has(m.id) && A.locate(m.anchor, index))) {
        undecided.clear();
        return commit();
      }
      if (Date.now() > giveUp) {
        marks = saveable();
        undecided.clear();
        return render();
      }
      await sleep(500);
    }
  }
  setInterval(() => { if (location.pathname !== path) onNavigate(); }, 400);

  chrome.storage.onChanged.addListener((changes) => {
    if (Object.entries(changes).map(([k, c]) => noteChange(k, c.newValue)).includes(true)) drawList();
    // Same chat open in two tabs.
    const c = changes[keyFor(path)];
    if (!c || JSON.stringify(c.newValue || []) === JSON.stringify(saveable())) return;
    marks = [...marks.filter((m) => undecided.has(m.id)), ...(c.newValue || [])];
    render();
  });

  document.documentElement.append(ui.host);
  (async () => {
    let all = {};
    try { all = await chrome.storage.local.get(null); } catch { /* extension reloaded */ }
    for (const [k, v] of Object.entries(all)) noteChange(k, v);
    panelOpen = !!(await read('bt-ui'))?.panelOpen;
    await load();
    saveName();
    // A deleted chat can send you to the home page before we get to look for its mark.
    const lost = Object.keys(all).filter((k) => k.startsWith(`bt-go:bt:${location.host}/`) && Date.now() - all[k].at < 15000);
    if (!lost.length || CONVERSATION.test(path) || SIGN_IN.test(path)) return;
    lost.forEach((k) => write(k));
    gone();
  })();
})();
