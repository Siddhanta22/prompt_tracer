/**
 * Holds attached files before the site sees them. Files come in three ways:
 * the file picker, drag-and-drop and paste. Each is caught in the capture
 * phase on window (this script loads at document_start, so its listeners
 * run before the site's). If any text file holds a sure finding, the
 * attachment panel opens; otherwise the files are handed on unchanged.
 * Files are read in memory only; nothing is stored or sent.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (PT.attachInstalled) return;
  PT.attachInstalled = true;

  const ours = new WeakSet(); // events this script dispatched
  const holding = new WeakSet(); // file inputs whose files are being checked

  function block(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function dispatch(target, event) {
    ours.add(event);
    target.dispatchEvent(event);
  }

  function transfer(files) {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    return dt;
  }

  // The panel and editor helpers load at document_idle; a file can't be
  // attached before then in practice, but wait for them if it is.
  const ready = () => new Promise((resolve) => {
    const poll = () => (PT.panel && PT.editor && PT.describe ? resolve() : setTimeout(poll, 50));
    poll();
  });

  // Checks the files and calls deliver(files to attach), or deliver([]) when
  // nothing should be attached.
  async function hold(files, deliver) {
    const results = await Promise.all(files.map((f) => PT.files.check(f)));
    const flagged = results.filter((r) => r.status === 'found');
    if (!flagged.length) return deliver(files);
    await ready();

    const tags = new Map();
    for (const r of flagged) PT.redaction.extendTags(tags, r.findings);
    const many = flagged.length > 1;
    const n = flagged.reduce((sum, r) => sum + r.findings.length, 0);
    const things = n === 1 ? '1 thing' : `${n} things`;
    const clean = results.filter((r) => r.status !== 'found').map((r) => r.file.name);
    const uniqueTags = [...new Set(flagged.flatMap((r) => r.findings.map((f) => tags.get(PT.redaction.keyOf(f)))))];

    const finish = (choice) => {
      PT.panel.hide('attach');
      deliver(results.flatMap((r) => {
        if (r.status !== 'found') return [r.file];
        if (choice === 'redact') return [PT.files.redactedCopy(r, tags)];
        return choice === 'anyway' ? [r.file] : [];
      }));
    };

    PT.panel.show({
      owner: 'attach',
      anchor: PT.editor.find(),
      title: many
        ? `Files held: ${things} in ${flagged.length} files shouldn't leave your browser`
        : `File held: ${things} in ${flagged[0].file.name} shouldn't leave your browser`,
      items: flagged.flatMap((r) => r.findings.map((f) => ({
        name: PT.describe.name(f.label),
        preview: PT.describe.preview(f),
        where: `${r.file.name}, line ${PT.describe.lineOf(r.text, f.start)}`,
      }))),
      note: [
        many ? 'The redacted copies have ' : 'The redacted copy has ',
        ...PT.panel.tagList(uniqueTags),
        ` in their place. The ${many ? 'files' : 'file'} on your computer ${many ? "aren't" : "isn't"} changed.`,
        ...(clean.length ? [` ${clean.join(', ')} had nothing to hold and ${clean.length > 1 ? 'are' : 'is'} attached as ${clean.length > 1 ? 'they are' : 'it is'}.`] : []),
      ],
      actions: [
        { label: many ? 'Attach redacted copies' : 'Attach redacted copy', key: 'Enter', style: 'primary', run: () => finish('redact') },
        { label: many ? 'Remove files' : 'Remove file', key: 'Esc', style: 'secondary', run: () => finish('remove') },
        { label: 'Attach anyway', style: 'quiet', run: () => finish('anyway') },
      ],
      onEscape: () => finish('remove'),
      // Another panel took its place: attach nothing that was held.
      onDismiss: () => finish('remove'),
    });
  }

  const checkable = (list) => {
    const files = [...(list || [])];
    return files.some((f) => PT.files.isCheckable(f)) ? files : null;
  };

  // File picker: the input fires input, then change. Both are held, and the
  // input is emptied at once, so no other script can read the files.
  function onPick(e) {
    const input = e.composedPath()[0];
    if (!(input instanceof HTMLInputElement) || input.type !== 'file' || ours.has(e)) return;
    if (holding.has(input)) return block(e);
    const files = checkable(input.files);
    if (!files) return;
    block(e);
    holding.add(input);
    input.files = new DataTransfer().files;
    hold(files, (out) => {
      holding.delete(input);
      if (!out.length || !input.isConnected) return;
      input.files = transfer(out).files;
      dispatch(input, new Event('input', { bubbles: true, composed: true }));
      dispatch(input, new Event('change', { bubbles: true }));
    });
  }
  window.addEventListener('input', onPick, true);
  window.addEventListener('change', onPick, true);

  // Drag-and-drop: the drop is held and dispatched again with the files to
  // attach. If none are left, the site gets a dragleave so its drop area
  // closes.
  window.addEventListener('drop', (e) => {
    if (ours.has(e) || !e.dataTransfer) return;
    const files = checkable(e.dataTransfer.files);
    if (!files) return;
    block(e);
    const target = e.composedPath()[0];
    const at = { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, bubbles: true, cancelable: true, composed: true };
    hold(files, (out) => {
      const to = target.isConnected ? target : document.body;
      if (!out.length) return dispatch(to, new DragEvent('dragleave', { ...at, dataTransfer: new DataTransfer() }));
      dispatch(to, new DragEvent('drop', { ...at, dataTransfer: transfer(out) }));
    });
  }, true);

  // Paste: pasted files are held and pasted again; text-only pastes are not
  // touched here (the message check covers them).
  window.addEventListener('paste', (e) => {
    if (ours.has(e) || !e.clipboardData) return;
    const files = checkable(e.clipboardData.files);
    if (!files) return;
    block(e);
    const target = e.composedPath()[0];
    hold(files, (out) => {
      if (!out.length) return;
      const to = target.isConnected ? target : PT.editor.find() || document.body;
      dispatch(to, new ClipboardEvent('paste', { clipboardData: transfer(out), bubbles: true, cancelable: true, composed: true }));
    });
  }, true);
})(globalThis);
