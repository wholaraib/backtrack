/* The floating controls. Lives in a shadow root so the site's CSS and ours never meet. */
var Backtrack = globalThis.Backtrack || (globalThis.Backtrack = {});

Backtrack.createUI = (on) => {
  const isMac = /Mac/i.test(navigator.platform);
  const key = (k) => (isMac ? `⌥${k}` : `Alt+${k}`);

  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; }
    .root {
      --bg: #fff; --fg: #1f1e1b; --dim: #6b6860; --line: #dedbd2; --hover: #f3f1ea;
      --amber: #ffbe28; --ink: #1d1600;
      font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--fg);
    }
    .root.dark { --bg: #2a2927; --fg: #f2f0ea; --dim: #aaa69b; --line: #45433e; --hover: #383632; }
    [hidden] { display: none !important; }
    button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--amber); outline-offset: 1px; }
    kbd { font: inherit; font-size: 11px; opacity: .65; white-space: nowrap; }

    .pill, .dock, .toast, .gutter {
      position: fixed; z-index: 2147483647; background: var(--bg);
      border: 1px solid var(--line); box-shadow: 0 4px 16px rgba(0,0,0,.16);
    }
    .pill { display: flex; border-radius: 9px; padding: 3px; gap: 2px; }
    .pill button { padding: 5px 10px; border-radius: 6px; white-space: nowrap; }
    .pill button:hover { background: var(--hover); }
    .pill .mark { background: var(--amber); color: var(--ink); font-weight: 600; }
    .pill .mark:hover { background: #ffcb52; }

    .icon { width: 17px; height: 17px; flex: none; fill: none; stroke: currentColor; stroke-width: 2;
      stroke-linecap: round; stroke-linejoin: round; }
    .cut { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .gutter { display: flex; gap: 2px; padding: 0 8px 0 0; background: none; border: 0; box-shadow: none; }
    .gutter.tall { flex-direction: column; }
    .gutter button { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 7px; color: var(--dim); }
    .gutter button:hover { background: var(--amber); color: var(--ink); }

    .dock { top: 100px; right: calc(var(--edge, 14px) + 28px); border-radius: 12px; width: max-content;
      max-width: min(240px, calc(100vw - 60px)); overflow: hidden; }
    .dock.open { width: 320px; max-width: calc(100vw - 60px); }
    .bar { display: flex; padding: 4px; gap: 4px; }
    .back { flex: 1; min-width: 0; text-align: left; padding: 6px 10px; border-radius: 8px; background: var(--amber);
      color: var(--ink); font-weight: 600; display: flex; gap: 8px; align-items: center; }
    .back:hover { background: #ffcb52; }
    .toggle { padding: 6px 9px; border-radius: 8px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .toggle:hover { background: var(--hover); }

    .toggle.mini { flex: 1; display: flex; gap: 6px; align-items: center; }
    .tabs { display: flex; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
    .tabs button { flex: 1; padding: 7px 0 5px; color: var(--dim); border-bottom: 2px solid transparent; }
    .tabs button:hover { color: var(--fg); }
    .tabs button[aria-pressed="true"] { color: var(--fg); font-weight: 600; border-bottom-color: var(--amber); }
    .search { padding: 8px 8px 2px; }
    input { width: 100%; min-width: 0; font: inherit; color: inherit; background: none; border: 1px solid var(--line); border-radius: 8px; padding: 5px 10px; outline: 0; }
    input:focus { border-color: var(--amber); }
    input::placeholder { color: var(--dim); opacity: 1; }

    .list { list-style: none; padding: 4px; max-height: min(50vh, 420px); overflow-y: auto; }
    .chat { display: flex; gap: 8px; align-items: baseline; padding: 9px 8px 2px; }
    .chat .name { flex: 1; font-weight: 600; }
    .chat .when { flex: none; font-size: 12px; color: var(--dim); }
    .none { padding: 10px 8px; color: var(--dim); }
    .row { display: flex; align-items: center; border-radius: 8px; }
    .row:hover { background: var(--hover); }
    a { color: inherit; text-decoration: none; }
    a:focus-visible { outline: 2px solid var(--amber); outline-offset: -2px; border-radius: 8px; }
    .go { flex: 1; min-width: 0; text-align: left; padding: 7px 4px 7px 8px; display: flex; gap: 10px; }
    .dot { flex: none; width: 10px; height: 10px; margin-top: 4px; border-radius: 50%; border: 2px solid var(--amber);
      background: var(--amber); }
    .visited .dot { background: none; }
    .title { display: block; font-weight: 500; }
    .title + .text { display: block; font-size: 12px; color: var(--dim); }
    .text:only-child { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: normal; overflow-wrap: anywhere; }
    .done { flex: none; padding: 6px 10px; color: var(--dim); border-radius: 8px; }
    .done:hover, .rename:hover { color: var(--fg); }
    .rename { flex: none; width: 0; height: 28px; padding: 0; overflow: hidden; display: grid; place-items: center; color: var(--dim); border-radius: 8px; }
    .rename .icon { width: 15px; height: 15px; }
    .row:hover .rename, .rename:focus-visible { width: 26px; }
    .editor { flex: 1; min-width: 0; display: flex; gap: 10px; align-items: center; padding: 6px 4px 6px 8px; }
    .editor .dot { margin: 0; }

    .rail { position: fixed; z-index: 2147483646; right: var(--edge, 14px); width: 20px; pointer-events: none; }
    .rail::before { content: ""; position: absolute; left: 9px; top: 0; bottom: 0; width: 2px; background: var(--line); }
    .view { position: absolute; left: 7px; width: 6px; border-radius: 3px; background: var(--dim); opacity: .55; }
    .tick { position: absolute; left: 0; width: 20px; height: 16px; margin-top: -8px; padding: 0; pointer-events: auto; }
    .tick::before { content: ""; position: absolute; left: 3px; top: 5px; width: 14px; height: 6px; border-radius: 3px;
      border: 2px solid var(--amber); background: var(--amber); }
    .tick.visited::before { background: var(--bg); }
    .tip { position: absolute; right: 24px; top: -6px; max-width: 260px; padding: 4px 10px; border-radius: 8px;
      background: var(--amber); color: var(--ink); font-size: 12px; display: none; }
    .tick:hover, .tick:focus-visible { z-index: 1; }
    .tick:hover .tip, .tick:focus-visible .tip { display: block; }
    .foot { display: flex; justify-content: space-between; padding: 7px 12px; color: var(--dim); font-size: 12px; border-top: 1px solid var(--line); }
    .foot button:hover { color: var(--fg); }

    .toast { bottom: 150px; left: 50%; transform: translateX(-50%); border-radius: 9px; padding: 8px 14px;
      display: flex; gap: 14px; max-width: calc(100vw - 40px); }
    .toast button { font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
  `;

  /** Tiny element builder. No innerHTML: some of these sites enforce Trusted Types. */
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'hidden') el.hidden = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids);
    return el;
  };

  const icon = (...paths) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  };

  const host = document.createElement('backtrack-ui');
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  shadow.adoptedStyleSheets = [sheet];

  const pill = h('div', { class: 'pill', hidden: true, onmousedown: (e) => e.preventDefault() },
    h('button', { class: 'mark', title: 'Mark this spot so you can come back to it', onclick: on.mark }, 'Mark ', h('kbd', {}, key('M'))),
    h('button', { class: 'ask', title: 'Mark this spot and quote it in the message box', onclick: on.ask }, 'Ask about this'),
  );
  const gutter = h('div', { class: 'gutter', hidden: true, onmousedown: (e) => e.preventDefault() },
    h('button', { class: 'g-mark', title: 'Mark this', 'aria-label': 'Mark this', onclick: on.markHovered },
      icon('M18 7v14l-6-4-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4z')),
    h('button', { class: 'g-ask', title: 'Ask about this', 'aria-label': 'Ask about this', onclick: on.askHovered },
      icon('M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', 'M10 9a2 2 0 1 1 2.6 1.9c-.4.1-.6.5-.6.9', 'M12 14.5v.01')),
  );
  const view = h('div', { class: 'view' });
  const rail = h('div', { class: 'rail', role: 'group', 'aria-label': 'Marks in this chat', hidden: true }, view);
  const ticks = new Map(); // mark id -> its marker, kept between updates so hover and focus survive
  const backText = h('span', { class: 'cut' });
  const count = h('button', { class: 'toggle', onclick: on.toggle });
  const list = h('ul', { class: 'list' });
  const hint = h('span', { role: 'status' });
  const clear = h('button', { class: 'clear', onclick: on.clear }, 'Clear all');
  const foot = h('div', { class: 'foot' }, hint, clear);
  const hereTab = h('button', { onclick: () => on.tab(false) }, 'This chat');
  const allTab = h('button', { onclick: () => on.tab(true) }, 'All chats');
  const tabs = h('div', { class: 'tabs' }, hereTab, allTab);
  const query = h('input', { type: 'text', placeholder: 'Search your marks', 'aria-label': 'Search your marks',
    oninput: () => draw(), onkeydown: (e) => { if (e.key === 'Escape') { query.value = ''; draw(); } } });
  const search = h('div', { class: 'search' }, query);
  const back = h('button', { class: 'back', title: `Go back (${key('B')}). Press again for the mark before it`, onclick: on.back },
    icon('M9 14l-4-4 4-4', 'M5 10h11a4 4 0 1 1 0 8h-1'), backText);
  const dock = h('div', { class: 'dock', role: 'region', 'aria-label': 'Backtrack', hidden: true },
    h('div', { class: 'bar' }, back, count), tabs, search, list, foot);
  const toastText = h('span', { role: 'status' });
  const toastBtn = h('button', {});
  const toastEl = h('div', { class: 'toast', hidden: true }, toastText, toastBtn);
  const root = h('div', { class: 'root' }, rail, gutter, pill, dock, toastEl);
  shadow.append(root);

  // Keep mouse use of our controls from clearing the page's selection or closing its menus.
  // And keep typing in the search box from reaching the site, which may move it to the message box.
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick', 'keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'paste']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }

  let toastTimer;
  let state = { rows: [], chats: [] };
  let editing = null; // { id, input } while a mark is being renamed

  const row = (mark, go, remove, chat) =>
    h('li', { class: `row${mark.visited ? ' visited' : ''}`, style: `padding-left: ${Math.min(mark.depth || 0, 6) * 18}px` }, go,
      h('button', { class: 'rename', title: 'Rename mark', 'aria-label': 'Rename mark', onclick: (e) => edit(mark, go, e.currentTarget, chat) },
        icon('M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z')),
      h('button', { class: 'done', title: 'Remove mark', 'aria-label': 'Remove mark', onclick: remove }, '✕'));
  /** Swap a mark's text for a box to name it. Enter or clicking away saves, Esc cancels. */
  function edit(mark, go, pencil, chat) {
    const input = h('input', { type: 'text', maxlength: '80', 'aria-label': 'Name for this mark', placeholder: mark.title || mark.label });
    input.value = mark.name || mark.title || '';
    const finish = (save) => {
      if (editing?.input !== input) return;
      editing = null;
      const name = input.value.replace(/\s+/g, ' ').trim();
      const same = name === (mark.name || '') || (!mark.name && name === mark.title);
      if (save && !same) on.rename(chat, mark.id, name === mark.title ? '' : name);
      draw();
    };
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return; // Enter is still choosing a character
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    editing = { id: mark.id, input };
    pencil.remove();
    go.replaceWith(h('div', { class: 'editor' }, h('span', { class: 'dot' }), input));
    input.focus();
    input.select();
  }
  const words = ({ name, title, label }) => [h('span', { class: 'dot' }),
    h('span', { class: 'cut' }, ...(name || title ? [h('span', { class: 'title cut' }, name || title)] : []), h('span', { class: 'text cut' }, label))];
  const rowHere = (m) => row(m, h('button', { class: 'go', title: m.label, onclick: () => on.go(m.id) }, ...words(m)), () => on.remove(m.id));
  const rowThere = (chat, m) => {
    const open = (e) => on.open(chat, m.id, e);
    return row({ ...m, depth: 0 }, h('a', { class: 'go', title: m.label, href: chat.url, onclick: open, onauxclick: open }, ...words(m)),
      () => on.removeFrom(chat, m.id), chat);
  };

  function dayOf(at) {
    if (!at) return '';
    const day = (t) => new Date(t).setHours(0, 0, 0, 0);
    const ago = Math.round((day(Date.now()) - day(at)) / 864e5);
    if (ago < 2) return ago < 1 ? 'Today' : 'Yesterday';
    const sameYear = new Date(at).getFullYear() === new Date().getFullYear();
    return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  }

  function draw() {
    const { rows, next, open, all, chats } = state;
    const mine = rows.length > 0;
    const every = all || !mine;
    dock.hidden = !mine && !chats.length;
    dock.classList.toggle('open', !!open);
    for (const el of [search, list, foot]) el.hidden = !open;
    tabs.hidden = !open || !mine;
    back.hidden = !mine;
    clear.hidden = every;
    hereTab.setAttribute('aria-pressed', !every);
    allTab.setAttribute('aria-pressed', every);
    backText.textContent = `Back to ${next?.name || next?.label || ''}`;
    count.classList.toggle('mini', !mine);
    count.setAttribute('aria-expanded', !!open);
    count.setAttribute('aria-label', mine ? `${rows.length} marks` : 'Marks from all chats');
    if (mine) count.textContent = `${rows.length} ${open ? '▴' : '▾'}`;
    else count.replaceChildren(icon('M18 7v14l-6-4-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4z'), `All chats ${open ? '▴' : '▾'}`);
    // Don't pull the box away while a name is being typed; the list is redrawn when that's done.
    if (editing && open && [...rows, ...chats.flatMap((c) => c.marks)].some((m) => m.id === editing.id)) return;
    editing = null;
    if (!open) query.value = '';
    if (!open && every) { list.replaceChildren(); return; }

    const wanted = query.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (...texts) => { const t = texts.filter(Boolean).join(' ').toLowerCase(); return wanted.every((w) => t.includes(w)); };
    const items = [];
    let found = 0;
    let inChats = 0;
    if (!every) {
      const shown = rows.filter((m) => hit(m.name, m.title, m.label));
      found = shown.length;
      items.push(...shown.map((m) => rowHere(wanted.length ? { ...m, depth: 0 } : m)));
    } else {
      for (const chat of chats) {
        const shown = chat.marks.filter((m) => hit(chat.name, chat.site, m.name, m.title, m.label));
        if (!shown.length) continue;
        found += shown.length;
        inChats++;
        const name = chat.name || `“${chat.marks[0].label}”`;
        const when = [chat.site, chat.here ? 'This chat' : dayOf(chat.at)].filter(Boolean).join(' · ');
        items.push(h('li', { class: 'chat' }, h('span', { class: 'name cut', title: name }, name), h('span', { class: 'when' }, when)),
          ...shown.map((m) => (chat.here ? rowHere({ ...m, depth: 0 }) : rowThere(chat, m))));
      }
    }
    if (!found) items.push(h('li', { class: 'none' }, 'No marks match that search.'));
    list.replaceChildren(...items);
    const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
    hint.textContent = every ? `${many(found, 'mark')} in ${many(inChats, 'chat')}`
      : wanted.length ? many(found, 'mark') : `${key('M')} mark, ${key('B')} back`;
  }

  return {
    host,

    syncTheme() {
      const probe = (el) => getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number);
      let bg = probe(document.body);
      if (!bg || bg[3] === 0) bg = probe(document.documentElement);
      const dark =
        bg && bg.length >= 3 && bg[3] !== 0 && /^rgb/.test(getComputedStyle(document.body).backgroundColor)
          ? (bg[0] + bg[1] + bg[2]) / 3 < 128
          : getComputedStyle(document.documentElement).colorScheme.includes('dark') ||
            document.documentElement.classList.contains('dark') ||
            document.body.classList.contains('dark-theme');
      root.classList.toggle('dark', !!dark);
    },

    showPill(rect) {
      pill.hidden = false;
      const { offsetWidth: w, offsetHeight: ht } = pill;
      const below = rect.bottom + 8;
      pill.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - w - 8))}px`;
      pill.style.top = `${below + ht < innerHeight ? below : Math.max(8, rect.top - ht - 8)}px`;
    },
    hidePill() { pill.hidden = true; },

    /** Buttons to the left of a paragraph: `left` is its edge, `middle` the middle of its first line. */
    showGutter(left, middle, min) {
      const room = left - min;
      gutter.classList.toggle('tall', room < 70);
      gutter.hidden = room < 40;
      if (gutter.hidden) return;
      gutter.style.left = `${left - gutter.offsetWidth}px`;
      gutter.style.top = `${middle - 14}px`;
    },
    hideGutter() { gutter.hidden = true; },

    /** Distance from the right of the window to the strip. The list sits just left of it. */
    place(right) { root.style.setProperty('--edge', `${right}px`); },

    /** ticks: [{ id, label, visited, at }], where `at` is 0 to 1 down the chat. Null hides the strip. */
    rail(data) {
      rail.hidden = !data;
      if (!data) return;
      const height = Math.max(0, data.bottom - data.top);
      rail.style.top = `${data.top}px`;
      rail.style.height = `${height}px`;
      for (const [id, el] of ticks) if (!data.ticks.some((t) => t.id === id)) { el.remove(); ticks.delete(id); }
      let last = -Infinity;
      for (const { id, label, visited, at } of data.ticks.toSorted((a, b) => a.at - b.at)) {
        let el = ticks.get(id);
        if (!el) {
          el = h('button', { onclick: () => on.go(id) }, h('span', { class: 'tip cut' }));
          ticks.set(id, el);
          rail.append(el);
        }
        el.setAttribute('aria-label', `Go to: ${label}`);
        el.firstChild.textContent = label;
        el.className = `tick${visited ? ' visited' : ''}`;
        last = Math.max(Math.min(at, 1) * height, last + 8); // keep neighbours apart
        el.style.top = `${last}px`;
      }
    },
    /** The part of the chat on screen, 0 to 1. */
    view(from, to) {
      view.style.top = `${from * 100}%`;
      view.style.height = `${(to - from) * 100}%`;
    },

    /**
     * rows: this chat's marks, [{ id, name, title, label, depth, visited }] in tree order. next: the mark "Back" goes to.
     * chats: every chat with marks, [{ key, name, site, url, at, marks, here }]. all: show those instead of rows.
     */
    render(now) { state = now; draw(); },

    toast(text, action, ms = 5000) {
      clearTimeout(toastTimer);
      toastText.textContent = text;
      toastBtn.hidden = !action;
      if (action) {
        toastBtn.textContent = action.label;
        toastBtn.onclick = () => { toastEl.hidden = true; action.run(); };
      }
      toastEl.hidden = false;
      toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
    },
    hideToast() { toastEl.hidden = true; },
  };
};
