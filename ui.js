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

    .pill, .dock, .toast {
      position: fixed; z-index: 2147483647; background: var(--bg);
      border: 1px solid var(--line); box-shadow: 0 4px 16px rgba(0,0,0,.16);
    }
    .pill { display: flex; border-radius: 9px; padding: 3px; gap: 2px; }
    .pill button { padding: 5px 10px; border-radius: 6px; white-space: nowrap; }
    .pill button:hover { background: var(--hover); }
    .pill .ask { background: var(--amber); color: var(--ink); font-weight: 600; }
    .pill .ask:hover { background: #ffcb52; }

    .dock { top: 100px; right: 20px; border-radius: 11px; max-width: calc(100vw - 40px); overflow: hidden; }
    .dock.open { width: 290px; }
    .bar { display: flex; padding: 4px; gap: 2px; }
    .back { flex: 1; text-align: left; padding: 6px 10px; border-radius: 7px; background: var(--amber);
      color: var(--ink); font-weight: 600; display: flex; gap: 10px; align-items: baseline; justify-content: space-between; }
    .back:hover { background: #ffcb52; }
    .toggle { padding: 6px 9px; border-radius: 7px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .toggle:hover { background: var(--hover); }

    .list { list-style: none; padding: 4px; max-height: min(50vh, 420px); overflow-y: auto; border-top: 1px solid var(--line); }
    .row { display: flex; align-items: flex-start; border-radius: 7px; position: relative; }
    .row:hover { background: var(--hover); }
    .rail { width: 14px; flex: none; align-self: stretch; border-left: 2px solid var(--line); margin-left: 9px; margin-right: -9px; }
    .go { flex: 1; min-width: 0; text-align: left; padding: 7px 4px 7px 26px; position: relative; }
    .go::before { content: ""; position: absolute; left: 6px; top: 11px; width: 8px; height: 8px;
      border-radius: 50%; border: 2px solid var(--amber); }
    .row.next .go::before { background: var(--amber); }
    .row.visited .text { color: var(--dim); }
    .text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .done { flex: none; padding: 6px 8px; color: var(--dim); border-radius: 7px; }
    .done:hover { color: var(--fg); }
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

  const host = document.createElement('backtrack-ui');
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  shadow.adoptedStyleSheets = [sheet];

  const pill = h('div', { class: 'pill', hidden: true, onmousedown: (e) => e.preventDefault() },
    h('button', { class: 'ask', title: 'Mark this spot and quote it in the message box', onclick: on.ask }, 'Ask about this'),
    h('button', { class: 'mark', onclick: on.mark }, 'Mark ', h('kbd', {}, key('M'))),
  );
  const count = h('button', { class: 'toggle', onclick: on.toggle });
  const list = h('ul', { class: 'list' });
  const foot = h('div', { class: 'foot' },
    h('span', {}, `${key('M')} mark, ${key('B')} back`),
    h('button', { class: 'clear', onclick: on.clear }, 'Clear all'),
  );
  const dock = h('div', { class: 'dock', role: 'region', 'aria-label': 'Backtrack', hidden: true },
    h('div', { class: 'bar' },
      h('button', { class: 'back', title: 'Go to your latest mark. Press again for the one before it', onclick: on.back }, '← Back', h('kbd', {}, key('B'))),
      count),
    list, foot);
  const toastText = h('span', { role: 'status' });
  const toastBtn = h('button', {});
  const toastEl = h('div', { class: 'toast', hidden: true }, toastText, toastBtn);
  const root = h('div', { class: 'root' }, pill, dock, toastEl);
  shadow.append(root);

  // Keep mouse use of our controls from clearing the page's selection or closing its menus.
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }

  let toastTimer;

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

    /** rows: [{ id, label, depth }] in tree order; nextId is where "Back" goes. */
    render(rows, nextId, open) {
      dock.hidden = !rows.length;
      dock.classList.toggle('open', open);
      list.hidden = foot.hidden = !open;
      count.textContent = `${rows.length} ${open ? '▴' : '▾'}`;
      count.setAttribute('aria-expanded', open);
      count.setAttribute('aria-label', `${rows.length} marks`);
      list.replaceChildren(...rows.map(({ id, label, depth, visited }) =>
        h('li', { class: `row${id === nextId ? ' next' : ''}${visited ? ' visited' : ''}` },
          ...Array.from({ length: Math.min(depth, 6) }, () => h('span', { class: 'rail' })),
          h('button', { class: 'go', title: 'Go to this mark', onclick: () => on.go(id) },
            h('span', { class: 'text' }, label)),
          h('button', { class: 'done', title: 'Remove mark', 'aria-label': 'Remove mark', onclick: () => on.remove(id) }, '✕'))));
    },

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
