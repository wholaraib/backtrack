/* Marks, the trail between them, and getting you back. */
(() => {
  const { anchor: A, createUI } = Backtrack;

  // Only used to draw nesting. If a site renames these, marks and "Back" still work; the list is just flat.
  const USER_MESSAGE = '[data-message-author-role="user"], [data-testid="user-message"], user-query';
  // Wrappers that usually stay in the page after a long chat unloads the message inside them.
  const TURN = ['data-turn-id', 'data-message-id', 'data-testid', 'id'];
  const CONVERSATION = /\/(?:c|chat|app)\/[\w-]{8,}/;
  const READ_LINE = 0.3; // marks land 30% down the screen

  let marks = []; // oldest first: { id, parent, label, anchor, spot, visited }. Only the user removes them.
  let lastVisited = null; // id of the mark you were last taken to
  let path = location.pathname;
  let panelOpen = false;
  let trip = 0; // bumped to cancel a jump in progress
  let tripStart = 0;
  const ranges = new Map(); // mark id -> live Range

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
      if (v && v.length !== 0) chrome.storage.local.set({ [k]: v });
      else chrome.storage.local.remove(k);
    } catch { ui.toast('Backtrack was updated. Refresh this page to keep saving marks.'); }
  }
  function commit() {
    if (CONVERSATION.test(path)) write(keyFor(path), marks);
    render();
  }

  /* ---------- drawing ---------- */

  function treeRows() {
    const rows = [];
    const open = new Set(marks.map((m) => m.id));
    const visit = (parent, depth) => {
      for (const m of marks) {
        if ((open.has(m.parent) ? m.parent : null) !== parent) continue;
        rows.push({ id: m.id, label: m.label, depth, visited: !!m.visited });
        visit(m.id, depth + 1);
      }
    };
    visit(null, 0);
    return rows;
  }

  function render() {
    refreshRanges();
    ui.syncTheme();
    ui.render(treeRows(), nextBack()?.id, panelOpen);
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
      for (const m of stale) {
        const r = A.locate(m.anchor, index);
        if (r) {
          r.len = A.strip(r.toString()).length;
          ranges.set(m.id, r);
          m.spot ||= spotOf(r);
        } else ranges.delete(m.id);
      }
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
        ?.closest('p, li, pre, blockquote, td, th, h1, h2, h3, h4, h5, h6');
      if (!block?.textContent.trim() || block.closest(A.SKIP)) continue;
      const range = document.createRange();
      range.selectNodeContents(block);
      return range;
    }
    return null;
  }

  /** Roughly where a mark lives, for when its message isn't loaded: which turn, and how far down. */
  function spotOf(range) {
    const el = scrollerOf(range.startContainer);
    const top = Math.round(el.scrollTop + range.getBoundingClientRect().top);
    for (let n = parentElement(range.startContainer); n && n !== el; n = n.parentElement) {
      for (const attr of TURN) {
        const value = n.getAttribute(attr);
        if (!value || value.length < 6) continue;
        const turn = `[${attr}="${CSS.escape(value)}"]`;
        if (document.querySelectorAll(turn).length === 1) return { top, turn };
      }
    }
    return { top };
  }

  /** A mark is a child of the latest mark you haven't returned to that has one of your questions between them. */
  function findParent(range, spot) {
    const questions = [...document.querySelectorAll(USER_MESSAGE)];
    return marks.findLast((m) => {
      if (m.visited) return false; // you came back from that detour, so it's over
      const r = ranges.get(m.id);
      if (!r) return !!m.spot && m.spot.top < spot.top && (!spot.turn || m.spot.turn !== spot.turn);
      return questions.some((q) => r.comparePoint(q, 0) > 0 && range.comparePoint(q, 0) < 0);
    })?.id ?? null;
  }

  function addMark() {
    const range = selectedRange() || readingRange();
    const anchor = range && A.describe(range);
    if (!anchor) { ui.toast('Select some text in the chat to mark it.'); return null; }
    const label = range.toString().replace(/\s+/g, ' ').trim().slice(0, 240);
    refreshRanges();
    const same = marks.find((m) => ['exact', 'prefix', 'suffix'].every((k) => m.anchor[k] === anchor[k]));
    if (same) return same;
    const spot = spotOf(range);
    const mark = { id: crypto.randomUUID(), parent: findParent(range, spot), label, anchor, spot };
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

  function quoteIntoComposer(label) {
    const box = composer();
    if (!box) return;
    const quote = label.length > 200 ? `${label.slice(0, 200).trimEnd()}…` : label;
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
    document.execCommand('insertText', false, `${draft.trim() ? ' ' : ''}About "${quote}": `);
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
  const scrollTo = (el, top) => el.scrollTo({ top, behavior: 'instant' });

  /** Wait for messages to finish loading here, returning as soon as the mark's text appears. */
  async function waitFor(mark, me, max) {
    const start = Date.now();
    let changed = 0;
    const watch = new MutationObserver((list) => {
      if (list.some((m) => m.target !== ui.host)) changed = Date.now();
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    try {
      for (;;) {
        const range = A.locate(mark.anchor);
        if (range || me !== trip) return range;
        await sleep(60);
        const now = Date.now();
        // Give it the full wait, plus longer if messages are still arriving.
        if ((now - start > max && now - changed > 200) || now - start > max * 3) return A.locate(mark.anchor);
      }
    } finally { watch.disconnect(); }
  }

  /**
   * Long chats unload messages that are off screen. Try the remembered place first,
   * then sweep the whole chat, giving each screen time to load.
   */
  async function hunt(mark, me) {
    ui.toast('Looking for that spot…', null, 120000);
    const el = chatScroller();
    const home = el.scrollTop;
    const { spot } = mark;

    const turn = spot?.turn && document.querySelector(spot.turn);
    if (turn) {
      const from = turn.getBoundingClientRect();
      scrollTo(el, el.scrollTop + from.top - innerHeight * READ_LINE);
      const range = await waitFor(mark, me, 1200);
      if (range || me !== trip) return range;
    }
    if (spot) {
      scrollTo(el, spot.top - innerHeight * READ_LINE);
      const range = await waitFor(mark, me, 1200);
      if (range || me !== trip) return range;
    }

    scrollTo(el, home);
    const giveUp = Date.now() + 90000;
    for (const dir of [-1, 1]) {
      let stuck = 0;
      while (stuck < 4 && Date.now() < giveUp) {
        const { scrollTop, scrollHeight } = el;
        // At the end, wiggle: sites load older messages in response to a scroll event.
        if (stuck) { scrollTo(el, scrollTop - dir * 60); await sleep(60); }
        scrollTo(el, scrollTop + dir * el.clientHeight * 0.7);
        const range = await waitFor(mark, me, 500);
        if (range || me !== trip) return range;
        const moved = Math.abs(el.scrollTop - scrollTop) > 1 || el.scrollHeight !== scrollHeight;
        stuck = moved ? 0 : stuck + 1;
      }
    }
    scrollTo(el, home);
    return null;
  }

  async function jumpTo(mark) {
    const me = ++trip;
    tripStart = Date.now();
    let range = A.locate(mark.anchor) || (await hunt(mark, me));
    if (me !== trip) { ui.hideToast(); return false; }
    if (!range) { ui.toast("Couldn't find that text. The message may have been edited or regenerated."); return false; }

    parentElement(range.startContainer).scrollIntoView({ block: 'center', behavior: 'instant' });
    // Off-screen messages have estimated heights, so correct until the line stops moving.
    for (let i = 0; i < 8; i++) {
      const rect = range.getClientRects()[0];
      if (!rect || !range.startContainer.isConnected) {
        await sleep(50);
        if (me !== trip) break;
        range = A.locate(mark.anchor);
        if (!range) break;
        continue;
      }
      const off = rect.top - innerHeight * READ_LINE;
      if (i > 1 && Math.abs(off) < 3) break;
      const el = scrollerOf(range.startContainer);
      scrollTo(el, el.scrollTop + off);
      await sleep(50);
      if (me !== trip) break; // you scrolled: you're in charge again
    }
    ui.hideToast();
    if (range) flash(range);
    return true;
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

  async function goBack() {
    const mark = nextBack();
    if (!mark) { ui.toast('No marks in this chat yet. Select some text to make one.'); return; }
    const here = chatScroller();
    const top = here.scrollTop;
    const startPath = path;
    const cameFrom = lastVisited;
    if (!(await jumpTo(mark)) || path !== startPath || !byId(mark.id)) return;
    lastVisited = mark.id;
    setVisited(mark.id, true);
    commit();
    const left = marks.filter((m) => !m.visited).length;
    ui.toast(left ? `Back at your mark. ${left} more to go.` : 'Back at your mark.', {
      label: 'Return',
      run: () => {
        if (path !== startPath) return;
        trip++;
        lastVisited = cameFrom;
        setVisited(mark.id, !!mark.visited);
        commit();
        scrollTo(here, top);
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
    back: goBack,
    go: goTo,
    remove: (id) => ui.toast('Mark removed.', { label: 'Undo', run: removeMark(id) }),
    clear: () => {
      const before = marks;
      const was = path;
      marks = [];
      commit();
      ui.toast('All marks removed.', { label: 'Undo', run: () => { if (path === was) { marks = before; commit(); } } });
    },
    toggle: () => { panelOpen = !panelOpen; write('bt-ui', { panelOpen }); render(); },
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
  document.addEventListener('scroll', () => ui.hidePill(), { capture: true, passive: true });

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
  for (const type of ['wheel', 'touchmove']) {
    window.addEventListener(type, () => {
      // Trackpads keep sending wheel events for a moment after you lift off; that isn't a cancel.
      if (Date.now() - tripStart > 1200) trip++;
    }, { capture: true, passive: true });
  }

  let pending;
  new MutationObserver(() => {
    if (!host().isConnected) document.documentElement.append(host());
    if (!marks.length || pending) return;
    pending = setTimeout(() => { pending = null; refreshRanges(); }, 700);
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  function host() { return ui.host; }

  async function load() {
    const at = path;
    const saved = (await read(keyFor(at))) || [];
    if (at !== path) return;
    marks = saved;
    render();
  }

  /** These are single-page apps, so opening another chat is just a URL change. */
  async function onNavigate() {
    const from = path;
    const carried = marks;
    lastVisited = null;
    path = location.pathname;
    trip++;
    ui.hidePill();
    ui.hideToast();
    // A brand-new chat gets its real URL after the first message. Bring its marks along.
    if (carried.length && !CONVERSATION.test(from) && CONVERSATION.test(path)) {
      const at = path;
      await sleep(1200);
      if (at !== path) return;
      const saved = (await read(keyFor(at))) || [];
      const index = A.buildIndex();
      const added = marks.filter((m) => A.locate(m.anchor, index));
      marks = [...saved, ...added];
      return added.length ? commit() : render();
    }
    marks = [];
    render();
    await load();
  }
  setInterval(() => { if (location.pathname !== path) onNavigate(); }, 400);

  // Same chat open in two tabs.
  chrome.storage.onChanged.addListener((changes) => {
    const c = changes[keyFor(path)];
    if (!c || JSON.stringify(c.newValue || []) === JSON.stringify(marks)) return;
    marks = c.newValue || [];
    render();
  });

  document.documentElement.append(ui.host);
  read('bt-ui').then((s) => { panelOpen = !!s?.panelOpen; load(); });
})();
