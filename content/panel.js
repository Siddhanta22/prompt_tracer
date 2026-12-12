/**
 * The stop panel: shown when a send is stopped. Lives in its own shadow root
 * so the site's CSS can't restyle it. All text goes in through textContent,
 * never as HTML. Only real user input (isTrusted) can press its buttons, so
 * a page script can't click "Send anyway" for the user.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const CSS = `
:host { all: initial; }
.panel { position: fixed; z-index: 2147483647; box-sizing: border-box; font: 14px/1.4 Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #18181b; background: #fff; border: 1px solid #d4d4d8; border-radius: 12px;
  box-shadow: 0 12px 32px rgba(24,24,27,.14), 0 2px 6px rgba(24,24,27,.06); overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; padding: 14px 16px 10px; }
h2 { margin: 0; font-size: 15px; font-weight: 600; }
.brand { margin-left: auto; font-size: 12px; color: #71717a; white-space: nowrap; }
ul { list-style: none; margin: 0; padding: 0 16px; display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow: auto; }
li { display: flex; align-items: center; gap: 12px; background: #fef2f2; border-radius: 8px; padding: 9px 12px; }
.name { font-weight: 500; min-width: 120px; }
code { font: 13px ui-monospace, "JetBrains Mono", Menlo, monospace; color: #52525b; }
.line { margin-left: auto; font-size: 12px; color: #71717a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 45%; }
.note { margin: 12px 16px 0; font-size: 13px; color: #52525b; }
.note code { font-size: 12px; background: #f4f4f5; border-radius: 4px; padding: 1px 5px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px; }
button { all: unset; box-sizing: border-box; height: 40px; display: inline-flex; align-items: center; gap: 8px; border-radius: 8px;
  font: 500 14px Inter, system-ui, sans-serif; cursor: pointer; }
button:focus-visible { outline: 2px solid #5b5bd6; outline-offset: 2px; }
.primary { padding: 0 16px; background: #5b5bd6; color: #fff; font-weight: 600; }
.primary:hover { background: #4c4cc4; }
.secondary { padding: 0 14px; border: 1px solid #d4d4d8; background: #fff; color: #18181b; }
.secondary:hover { background: #fafafa; }
.quiet { padding: 0 12px; color: #52525b; text-decoration: underline; text-underline-offset: 3px; }
kbd { font: 500 11px Inter, system-ui, sans-serif; border-radius: 4px; padding: 2px 6px; background: rgba(255,255,255,.2); }
.secondary kbd { background: #f4f4f5; color: #52525b; }
.foot { margin-left: auto; font-size: 12px; color: #71717a; }
.error { margin: 10px 16px 0; color: #af2f2f; font-size: 13px; }
@media (prefers-color-scheme: dark) {
  .panel { color: #f4f4f5; background: #19191c; border-color: #3f3f45; box-shadow: 0 12px 32px rgba(0,0,0,.5); }
  li { background: #3a1d1f; }
  code, .note, .quiet { color: #a8a8ad; }
  .brand, .line, .foot { color: #8b8b92; }
  .note code { background: #28282c; }
  .primary { background: #6e6ee8; } .primary:hover { background: #8b8bf0; }
  .secondary { background: #202023; border-color: #3f3f45; color: #f4f4f5; } .secondary:hover { background: #28282c; }
  .secondary kbd { background: #28282c; color: #a8a8ad; }
  .error { color: #f18b8b; }
}
@media (prefers-reduced-motion: no-preference) {
  .panel { animation: in .14s ease-out; }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } }
}`;

  const SHIELD = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d13c3c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg>';

  let host = null;
  let cleanup = null;
  let current = null; // the options of the open panel
  const waiting = []; // panels covered by a newer one, newest last
  const MAX_ITEMS = 50;

  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(cls, label, key) {
    const b = el('button', { type: 'button', class: cls });
    b.append(document.createTextNode(label));
    if (key) b.append(el('kbd', {}, key));
    return b;
  }

  // Inline text for the note: strings, and { code } for tags.
  function tagList(tags) {
    const parts = [];
    tags.forEach((t, i) => {
      if (i) parts.push(i === tags.length - 1 ? ' and ' : ', ');
      parts.push({ code: t });
    });
    return parts;
  }

  /**
   * show({ owner, anchor, title, items: [{ name, preview, where }], note: parts,
   *        error?, actions: [{ label, key?, style, run }], onEscape, waits? })
   * owner: 'send' or 'attach', so each part only closes its own panel.
   * waits: if another panel opens over this one, this one comes back when
   * that one closes (held files must not be dropped silently).
   * onClose: called whenever this panel goes away, however it closes.
   */
  function show(opts) {
    if (current?.waits) waiting.push(current);
    close();
    current = opts;
    host = document.createElement('prompt-tracer-panel');
    host.dataset.owner = opts.owner;
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const panel = el('section', { class: 'panel', role: 'dialog', 'aria-labelledby': 'pt-title', 'aria-describedby': 'pt-note' });

    const head = el('div', { class: 'head' });
    head.insertAdjacentHTML('afterbegin', SHIELD); // static markup, no user data
    head.append(el('h2', { id: 'pt-title' }, opts.title), el('span', { class: 'brand' }, 'Prompt Tracer'));

    const list = el('ul');
    for (const item of opts.items.slice(0, MAX_ITEMS)) {
      const li = el('li');
      li.append(el('span', { class: 'name' }, item.name), el('code', {}, item.preview), el('span', { class: 'line', title: item.where }, item.where));
      list.append(li);
    }
    if (opts.items.length > MAX_ITEMS) list.append(el('li', {}, `and ${opts.items.length - MAX_ITEMS} more`));

    const note = el('p', { class: 'note', id: 'pt-note' });
    for (const part of opts.note) note.append(typeof part === 'string' ? document.createTextNode(part) : el('code', {}, part.code));

    const actions = el('div', { class: 'actions' });
    const buttons = opts.actions.map((a) => {
      const b = button(a.style, a.label, a.key);
      actions.append(b);
      return b;
    });
    actions.append(el('span', { class: 'foot' }, 'Checked on this device. Nothing sent or stored.'));
    const primary = buttons[0];

    panel.append(head, list, note);
    if (opts.error) panel.append(el('p', { class: 'error', role: 'alert' }, opts.error));
    panel.append(actions);
    shadow.append(style, panel);
    document.documentElement.append(host);
    place(panel, opts.anchor);

    // A key that opened the panel (the Enter that stopped a send) may still be
    // held or repeating: focus the first button only once that key is
    // released, so one press can't also trigger it.
    let armed = false;
    const arm = () => {
      armed = true;
      primary.focus();
    };
    const armTimer = setTimeout(arm, 600);
    const onKeyUp = (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        clearTimeout(armTimer);
        window.removeEventListener('keyup', onKeyUp, true);
        if (!armed) arm();
      }
    };
    window.addEventListener('keyup', onKeyUp, true);

    // A mouse click (detail >= 1) is always deliberate; keyboard activation
    // (detail 0) waits until the opening key is released.
    opts.actions.forEach((a, i) => buttons[i].addEventListener('click', (e) => {
      if (!e.isTrusted || (e.detail === 0 && !armed)) return;
      e.preventDefault();
      e.stopPropagation();
      a.run();
    }));
    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && e.isTrusted) {
        e.preventDefault();
        e.stopPropagation();
        opts.onEscape();
      }
    });

    const reposition = () => host && place(panel, opts.anchor);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    cleanup = () => {
      clearTimeout(armTimer);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }

  // Above the message box, as wide as it (360-760 px, never wider than the
  // window); below it if there's no room above. With no message box, near
  // the bottom of the window.
  function place(panel, anchor) {
    const r = anchor && anchor.isConnected ? anchor.getBoundingClientRect()
      : { left: (window.innerWidth - 760) / 2, width: 760, top: window.innerHeight - 24, bottom: window.innerHeight - 24 };
    const width = Math.min(window.innerWidth - 16, Math.max(360, Math.min(760, r.width)));
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    panel.style.width = `${width}px`;
    panel.style.left = `${left}px`;
    const h = panel.offsetHeight;
    if (r.top - h - 12 >= 8) {
      panel.style.top = `${r.top - h - 12}px`;
    } else {
      panel.style.top = `${Math.min(r.bottom + 12, window.innerHeight - h - 8)}px`;
    }
  }

  function close() {
    current?.onClose?.();
    current = null;
    cleanup?.();
    cleanup = null;
    host?.remove();
    host = null;
  }

  // owner: close only if the open panel is that owner's. A panel that was
  // waiting underneath comes back.
  function hide(owner) {
    if (owner && current?.owner !== owner) return;
    close();
    if (waiting.length) show(waiting.pop());
  }

  const isOpen = () => !!host;

  PT.panel = { show, hide, isOpen, tagList };
})(globalThis);
