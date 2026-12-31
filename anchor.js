/*
 * Anchoring: turns a piece of chat text into something we can save and find again.
 *
 * Chat apps re-render constantly, so DOM references and scroll offsets go stale.
 * We save the text itself plus the text around it, and search for it later.
 * All whitespace is ignored, which makes matching immune to re-rendering quirks.
 */
var Backtrack = globalThis.Backtrack || (globalThis.Backtrack = {});

Backtrack.anchor = (() => {
  const SKIP =
    'nav, aside, script, style, noscript, textarea, input, button, [contenteditable="true"], backtrack-ui';
  const CONTEXT = 60;
  const MAX_EXACT = 1000;

  const strip = (s) => s.replace(/\s+/g, '');

  /** Flatten the page's readable text into one string, remembering where each piece came from. */
  function buildIndex(root = document.body) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.nodeType === Node.TEXT_NODE
          ? NodeFilter.FILTER_ACCEPT
          : n.matches(SKIP)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_SKIP,
    });
    const segs = [];
    const parts = [];
    let pos = 0;
    while (walker.nextNode()) {
      const text = strip(walker.currentNode.data);
      if (!text) continue;
      segs.push({ node: walker.currentNode, start: pos, len: text.length });
      parts.push(text);
      pos += text.length;
    }
    return { text: parts.join(''), segs };
  }

  /** Text position -> DOM point. `end` picks the point after the character, not before it. */
  function toPoint({ segs }, pos, end) {
    const target = end ? pos - 1 : pos;
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].start <= target) lo = mid;
      else hi = mid - 1;
    }
    const { node, start } = segs[lo];
    let left = target - start;
    for (let i = 0; i < node.data.length; i++) {
      if (/\s/.test(node.data[i])) continue;
      if (left-- === 0) return [node, end ? i + 1 : i];
    }
    return [node, node.data.length];
  }

  function toRange(index, start, end) {
    const range = document.createRange();
    range.setStart(...toPoint(index, start, false));
    range.setEnd(...toPoint(index, end, true));
    return range;
  }

  /** DOM range -> saveable anchor, or null when it holds no chat text. */
  function describe(range, index = buildIndex()) {
    const hit = index.segs.filter((s) => range.intersectsNode(s.node));
    if (!hit.length) return null;
    const first = hit[0];
    const last = hit[hit.length - 1];
    const before = (node, offset) => strip(node.data.slice(0, offset)).length;
    const start =
      first.start + (first.node === range.startContainer ? before(first.node, range.startOffset) : 0);
    let end =
      last.start + (last.node === range.endContainer ? before(last.node, range.endOffset) : last.len);
    end = Math.min(end, start + MAX_EXACT);
    if (end <= start) return null;
    return {
      exact: index.text.slice(start, end),
      prefix: index.text.slice(Math.max(0, start - CONTEXT), start),
      suffix: index.text.slice(end, end + CONTEXT),
      pos: start,
    };
  }

  /** Rules out hidden and screen-reader-only copies, but not messages the browser is skipping off-screen. */
  const isVisible = (range) => {
    const el = range.startContainer.parentElement;
    const r = el.getBoundingClientRect();
    return el.checkVisibility() && r.width > 2 && r.height > 2;
  };

  /**
   * Find an anchor in the current page. The same words often appear more than once
   * (you quote them in your question, the reply repeats them), so each match is scored
   * by how much of the surrounding text agrees. Better no match than the wrong one.
   */
  function locate(anchor, index = buildIndex()) {
    const { text } = index;
    const { exact, prefix, suffix, pos } = anchor;
    const needed = Math.min(10, (prefix.length + suffix.length) / 4);
    const found = [];
    for (let at = text.indexOf(exact); at !== -1; at = text.indexOf(exact, at + 1)) {
      let score = 0;
      for (let i = 1; i <= prefix.length && text[at - i] === prefix[prefix.length - i]; i++) score++;
      const after = at + exact.length;
      for (let i = 0; i < suffix.length && text[after + i] === suffix[i]; i++) score++;
      if (score >= needed) found.push({ at, score });
    }
    found.sort((a, b) => b.score - a.score || Math.abs(a.at - pos) - Math.abs(b.at - pos));
    for (const { at } of found) {
      const range = toRange(index, at, at + exact.length);
      if (isVisible(range)) return range;
    }
    return null;
  }

  return { SKIP, buildIndex, describe, locate, strip };
})();
