/**
 * The site's message box: finding it, reading it, and changing it the way a
 * user edit would.
 *
 * Reading builds the text the engine scans plus a map back to the page's
 * text nodes, so a finding's offsets can be turned into a DOM Range (for
 * underlines and for redaction) without touching the site's DOM.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const OWN_UI = 'prompt-tracer-panel, prompt-tracer-overlay';

  function isEditor(el) {
    if (!el || !el.isConnected || el.closest(OWN_UI)) return false;
    return el.tagName === 'TEXTAREA' || el.isContentEditable;
  }

  // The editing host of a focused contenteditable, not the child it landed in.
  function editingHost(el) {
    if (!el || !el.isContentEditable) return el;
    while (el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
    return el;
  }

  const visible = (el) => el.getClientRects().length > 0;
  let last = null;

  // Prefer the box the user is typing in, then the last one they typed in,
  // then the last visible editor on the page (the composer sits below any
  // boxes for editing earlier messages).
  function find() {
    const active = editingHost(document.activeElement);
    if (isEditor(active)) return (last = active);
    if (isEditor(last) && visible(last)) return last;
    const all = [...document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')]
      .filter((el) => isEditor(el) && visible(el) && editingHost(el) === el);
    return all.length ? all[all.length - 1] : null;
  }

  const BLOCK = new Set(['P', 'DIV', 'LI', 'PRE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'TR', 'SECTION', 'ARTICLE']);

  // { text, rangeFor(start, end) }. For a contenteditable, blocks and <br>
  // become line breaks, as the user sees them.
  function read(el) {
    if (el.tagName === 'TEXTAREA') return { text: el.value, rangeFor: null };
    let text = '';
    const nodes = []; // [textNode, offsetInText]
    const walk = (node) => {
      for (let n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === Node.TEXT_NODE) {
          nodes.push([n, text.length]);
          text += n.data;
        } else if (n.nodeType === Node.ELEMENT_NODE) {
          if (n.tagName === 'BR') {
            text += '\n';
            continue;
          }
          const block = BLOCK.has(n.tagName);
          if (block && text && !text.endsWith('\n')) text += '\n';
          walk(n);
          if (block && text && !text.endsWith('\n')) text += '\n';
        }
      }
    };
    walk(el);

    function point(offset, preferEnd) {
      // Last text node starting at or before offset.
      let lo = 0;
      let hi = nodes.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (nodes[mid][1] <= offset) {
          idx = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      if (idx < 0) return nodes.length ? [nodes[0][0], 0] : null;
      const [node, at] = nodes[idx];
      if (preferEnd && offset === at && idx > 0) {
        const [prev, prevAt] = nodes[idx - 1];
        return [prev, Math.min(prev.data.length, offset - prevAt)];
      }
      return [node, Math.min(node.data.length, offset - at)];
    }

    function rangeFor(start, end) {
      const a = point(start, false);
      const b = point(end, true);
      if (!a || !b) return null;
      const range = document.createRange();
      range.setStart(a[0], a[1]);
      range.setEnd(b[0], b[1]);
      return range;
    }

    return { text, rangeFor };
  }

  function select(el, model, start, end) {
    el.focus();
    if (el.tagName === 'TEXTAREA') {
      el.setSelectionRange(start, end);
      return true;
    }
    const range = model.rangeFor(start, end);
    if (!range) return false;
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  // Replace [start, end) with text through the browser's editing pipeline, so
  // the site's editor sees an ordinary edit (beforeinput/input) and Undo works.
  function replace(el, start, end, text) {
    const model = read(el);
    if (!select(el, model, start, end)) return false;
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch {
      ok = false;
    }
    if (!ok && el.tagName === 'TEXTAREA') {
      el.setRangeText(text, start, end, 'end');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: text }));
      ok = true;
    }
    return ok;
  }

  const editor = { find, read, select, replace, isEditor, OWN_UI };
  PT.editor = editor;
})(globalThis);
