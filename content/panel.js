/**
 * The stop panel: shown when a send is stopped or a file is held. Lives in
 * its own shadow root so the site's CSS can't restyle it. All text goes in
 * through textContent, never as HTML. Only real user input (isTrusted) can
 * press its buttons, so a page script can't click "Send anyway" for the user.
 * Also the short confirmation shown after a choice (toast).
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const STYLES = `
:host { all: initial; }
.panel, .toast { position: fixed; z-index: 2147483647; box-sizing: border-box; font: 14px/1.4 Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--pt-text); background: var(--pt-bg); border: 1px solid var(--pt-border-strong); border-radius: 12px; box-shadow: var(--pt-shadow); }
.panel { overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; padding: 14px 16px 12px; }
h2 { margin: 0; font-size: 15px; font-weight: 600; }
.brand { margin-left: auto; font-size: 12px; color: var(--pt-text3); white-space: nowrap; }
ul { list-style: none; margin: 0 16px; padding: 0; border: 1px solid var(--pt-border); border-radius: 10px; max-height: 268px; overflow: auto; }
li { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 4px 0 12px; border-top: 1px solid var(--pt-border); }
li:first-child { border-top: 0; }
li.unsure { background: var(--pt-amber-bg); }
li.done { background: var(--pt-green-bg); }
li svg { flex-shrink: 0; }
.name { font-weight: 500; width: 150px; flex-shrink: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
code { font: 13px ui-monospace, "JetBrains Mono", Menlo, monospace; color: var(--pt-text2); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
li.done code { color: var(--pt-green); }
.where { font-size: 12px; color: var(--pt-text3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 40%; }
.note { margin: 10px 16px 0; font-size: 13px; color: var(--pt-text2); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px; }
button { all: unset; box-sizing: border-box; height: 40px; display: inline-flex; align-items: center; gap: 8px; border-radius: 8px;
  font: 500 14px Inter, system-ui, sans-serif; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--pt-accent); outline-offset: 2px; }
.primary { padding: 0 16px; background: var(--pt-accent); color: var(--pt-on-accent); font-weight: 600; }
.primary:hover { background: var(--pt-accent-hover); }
.secondary { padding: 0 14px; border: 1px solid var(--pt-border-strong); background: var(--pt-bg); color: var(--pt-text); }
.secondary:hover { background: var(--pt-surface); }
.quiet { margin-left: auto; padding: 0 8px; color: var(--pt-text2); text-decoration: underline; text-underline-offset: 3px; }
.row { height: 44px; min-width: 72px; justify-content: flex-end; padding: 0 12px; font-size: 13px; font-weight: 600; color: var(--pt-accent-text); }
li.done .row { color: var(--pt-text2); font-weight: 500; }
.row:hover { text-decoration: underline; text-underline-offset: 3px; }
.row:focus-visible { outline-offset: -4px; }
kbd { font: 500 11px Inter, system-ui, sans-serif; border-radius: 4px; padding: 2px 6px; background: rgba(255,255,255,.2); }
.secondary kbd { background: var(--pt-muted); color: var(--pt-text2); }
.error { margin: 10px 16px 0; color: var(--pt-red-text); font-size: 13px; }
.toast { display: flex; align-items: center; gap: 12px; padding: 10px 8px 10px 14px; max-width: 560px; }
.toast button { height: 32px; padding: 0 8px; font-size: 13px; font-weight: 600; color: var(--pt-accent-text); text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 520px) { .name { width: 110px; } .where { display: none; } }
@media (prefers-reduced-motion: no-preference) {
  .panel, .toast { animation: in .14s ease-out; }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } }
}`;

  const svg = (paths, color) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const SHIELD = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--pt-red)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg>';
  const ICONS = {
    secret: '<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L20 3"/><path d="M16 7l3 3"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    iban: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8"/><path d="M3 20h18"/>',
    ssn: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2.5"/><path d="M14 10h4M14 14h4"/>',
  };
  const TICK = svg('<path d="M5 12l5 5L20 7"/>', 'var(--pt-green)');

  let host = null;
  let cleanup = null;
  let current = null; // the options of the open panel
  let armed = false;
  const waiting = []; // panels covered by a newer one, newest last
  const MAX_ITEMS = 200;

  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // Static icon markup, no user data.
  function icon(markup) {
    const t = document.createElement('template');
    t.innerHTML = markup;
    return t.content.firstChild;
  }

  // A click that is the user's: always for a mouse; for the keyboard only
  // once the key that opened the panel is released.
  // always: for the toast, which is never opened by a key still held.
  function onPress(button, run, { always = false } = {}) {
    button.addEventListener('click', (e) => {
      if (!e.isTrusted || (e.detail === 0 && !armed && !always)) return;
      e.preventDefault();
      e.stopPropagation();
      run();
    });
  }

  function makeHost(tag, owner, theme) {
    const h = document.createElement(tag);
    if (owner) h.dataset.owner = owner;
    h.dataset.theme = theme;
    const shadow = h.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `:host { ${PT.colors.vars(theme)} }${STYLES}`;
    shadow.append(style);
    return { h, shadow };
  }

  /**
   * show({ owner, anchor, title, items, note?, error?, actions, onEscape,
   *        waits?, onClose? })
   * items: [{ id, name, preview, tag, where, tier, kind, done?, action?: { label, run } }]
   * actions: [{ label, key?, style, run }]; the first one gets focus.
   * owner: 'send' or 'attach', so each part only closes its own panel.
   * waits: if another panel opens over this one, this one comes back when
   * that one closes (held files must not be dropped silently).
   * onClose: called whenever this panel goes away, however it closes.
   */
  function show(opts) {
    if (current?.waits) waiting.push(current);
    close();
    hideToast();
    current = opts;
    const theme = PT.colors.siteTheme(opts.anchor);
    const { h, shadow } = makeHost('prompt-tracer-panel', opts.owner, theme);
    host = h;
    const panel = el('section', { class: 'panel', role: 'dialog', 'aria-labelledby': 'pt-title' });
    shadow.append(panel);
    document.documentElement.append(host);
    render(panel, opts);
    place(panel, opts.anchor);

    // A key that opened the panel (the Enter that stopped a send) may still be
    // held or repeating: focus the first button only once that key is
    // released, so one press can't also trigger it.
    armed = false;
    const arm = () => {
      armed = true;
      panel.querySelector('.actions button')?.focus();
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

    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && e.isTrusted) {
        e.preventDefault();
        e.stopPropagation();
        current?.onEscape();
      }
    });

    const reposition = () => host && place(panel, current?.anchor);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    cleanup = () => {
      clearTimeout(armTimer);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }

  // Redraws the open panel with new options (rows redacted, a new title),
  // keeping keyboard focus on the same control, or on `focus` (a row's id
  // after its button moved focus into the message box).
  function update(opts, focus) {
    if (!host || current?.owner !== opts.owner) return;
    const panel = host.shadowRoot.querySelector('.panel');
    const row = focus === undefined ? -1 : (opts.items || current.items).findIndex((i) => i.id === focus);
    const focused = row >= 0 ? `row:${row}` : host.shadowRoot.activeElement?.dataset.focusKey;
    const list = panel.querySelector('ul');
    const scroll = list ? list.scrollTop : 0;
    current = { ...current, ...opts };
    render(panel, current);
    const newList = panel.querySelector('ul');
    if (newList) newList.scrollTop = scroll;
    place(panel, current.anchor);
    const target = (focused && [...panel.querySelectorAll('[data-focus-key]')].find((b) => b.dataset.focusKey === focused)) || panel.querySelector('.actions button');
    target?.focus();
  }

  function render(panel, opts) {
    panel.replaceChildren();
    const head = el('div', { class: 'head' });
    head.append(icon(SHIELD), el('h2', { id: 'pt-title' }, opts.title), el('span', { class: 'brand' }, 'Prompt Tracer'));

    const list = el('ul');
    opts.items.slice(0, MAX_ITEMS).forEach((item, index) => {
      const li = el('li', { class: [item.tier === 'unsure' ? 'unsure' : '', item.done ? 'done' : ''].join(' ').trim() });
      const color = item.tier === 'unsure' ? 'var(--pt-amber)' : 'var(--pt-red)';
      li.append(
        icon(item.done ? TICK : svg(ICONS[item.kind] || ICONS.secret, color)),
        el('span', { class: 'name', title: item.name }, item.name),
        el('code', {}, item.done ? item.tag : item.preview),
        el('span', { class: 'where', title: item.where }, item.where),
      );
      if (item.action) {
        const b = el('button', { type: 'button', class: 'row', 'aria-label': `${item.action.label} ${item.name.replace(/\?$/, '')}`, 'data-focus-key': `row:${index}` }, item.action.label);
        onPress(b, item.action.run);
        li.append(b);
      }
      list.append(li);
    });
    if (opts.items.length > MAX_ITEMS) list.append(el('li', {}, `and ${opts.items.length - MAX_ITEMS} more`));
    panel.append(head, list);

    if (opts.note) {
      const note = el('p', { class: 'note' });
      for (const part of opts.note) note.append(typeof part === 'string' ? document.createTextNode(part) : el('code', {}, part.code));
      panel.append(note);
    }
    if (opts.error) panel.append(el('p', { class: 'error', role: 'alert' }, opts.error));

    const actions = el('div', { class: 'actions' });
    for (const a of opts.actions) {
      const b = el('button', { type: 'button', class: a.style, 'data-focus-key': `action:${a.label}` });
      b.append(document.createTextNode(a.label));
      if (a.key) b.append(el('kbd', {}, a.key));
      onPress(b, a.run);
      actions.append(b);
    }
    panel.append(actions);
  }

  // Above the message box, as wide as it (360-760 px, never wider than the
  // window); below it if there's no room above. With no message box, near
  // the bottom of the window.
  function anchorRect(anchor) {
    return anchor && anchor.isConnected ? anchor.getBoundingClientRect()
      : { left: (window.innerWidth - 760) / 2, width: 760, top: window.innerHeight - 24, bottom: window.innerHeight - 24 };
  }

  function place(panel, anchor, { minWidth = 360 } = {}) {
    const r = anchorRect(anchor);
    const width = Math.min(window.innerWidth - 16, Math.max(minWidth, Math.min(760, r.width)));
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

  // A short confirmation above the message box after a choice, with one
  // optional action. It goes away by itself, or when a panel opens.
  let toastHost = null;
  let toastTimer = null;
  function toast({ text, anchor, action }) {
    hideToast();
    const { h, shadow } = makeHost('prompt-tracer-toast', null, PT.colors.siteTheme(anchor));
    toastHost = h;
    const box = el('div', { class: 'toast', role: 'status' });
    box.append(el('span', {}, text));
    if (action) {
      const b = el('button', { type: 'button' }, action.label);
      onPress(b, () => {
        hideToast();
        action.run();
      }, { always: true });
      box.append(b);
    }
    shadow.append(box);
    document.documentElement.append(h);
    const r = anchorRect(anchor);
    box.style.left = `${Math.max(8, r.left)}px`;
    box.style.top = `${Math.max(8, r.top - box.offsetHeight - 12)}px`;
    toastTimer = setTimeout(hideToast, 8000);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastHost?.remove();
    toastHost = null;
  }

  // Inline text for a note: strings, and { code } for tags.
  function tagList(tags) {
    const parts = [];
    tags.forEach((t, i) => {
      if (i) parts.push(i === tags.length - 1 ? ' and ' : ', ');
      parts.push({ code: t });
    });
    return parts;
  }

  PT.panel = { show, update, hide, isOpen, toast, hideToast, tagList };

  // The welcome page's demo presses the panel's buttons itself, by label.
  // Only there: on chat sites, nothing but the user's own clicks can.
  if (location.protocol === 'chrome-extension:') {
    PT.panel.demo = {
      target(label) {
        return [...(host?.shadowRoot.querySelectorAll('button') || [])].find((b) => b.textContent.startsWith(label) || b.getAttribute('aria-label') === label);
      },
      press(label) {
        const row = current?.items.find((i) => i.action && `${i.action.label} ${i.name.replace(/\?$/, '')}` === label);
        (row?.action || current?.actions.find((a) => a.label === label))?.run();
      },
    };
  }
})(globalThis);
