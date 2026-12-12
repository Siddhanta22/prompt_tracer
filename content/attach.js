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
  const pairing = new WeakSet(); // file inputs between a held input event and its change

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
  // nothing should be attached. If anything fails, nothing is attached:
  // a file that wasn't checked must not go out.
  function hold(files, deliver) {
    holdOrThrow(files, deliver).catch((err) => {
      console.error('Prompt Tracer: could not check the attached files', err);
      deliver([]);
    });
  }

  async function holdOrThrow(files, deliver) {
    const results = await Promise.all(files.map((f) => PT.files.check(f)));
    // Values this tab was told to let through don't hold a file.
    for (const r of results) {
      if (r.status !== 'found') continue;
      r.findings = PT.memory.filter(r.findings);
      if (!r.findings.length) r.status = 'clean';
    }
    const flagged = results.filter((r) => r.status === 'found');
    if (!flagged.length) return deliver(files);
    await ready();

    const tags = new Map();
    for (const r of flagged) PT.redaction.extendTags(tags, r.findings);
    const many = flagged.length > 1;
    const clean = results.filter((r) => r.status !== 'found').map((r) => r.file.name);
    const rows = PT.describe.rows(flagged.flatMap((r) => {
      const lines = PT.files.lineNumbers(r.text, r.findings);
      return r.findings.map((f, i) => ({ finding: f, file: r.file.name, line: lines[i] }));
    }), tags);

    const finish = (choice) => {
      PT.panel.hide('attach');
      const keys = PT.saves.keysOf(flagged.flatMap((r) => r.findings));
      // Redacted or removed: none of the held values went out.
      if (choice !== 'anyway') PT.saves.record(keys);
      deliver(results.flatMap((r) => {
        if (r.status !== 'found') return [r.file];
        if (choice === 'redact') return [PT.files.redactedCopy(r, tags)];
        return choice === 'anyway' ? [r.file] : [];
      }));
      if (choice === 'anyway') {
        // Attached as they are: this tab won't ask about these values again.
        PT.memory.remember([...keys.keys()]);
        PT.panel.toast({
          anchor: PT.editor.find(),
          text: `Attached as written. Won't ask about ${keys.size === 1 ? 'it' : `these ${keys.size}`} again in this tab.`,
          action: { label: 'Ask again', run: () => PT.memory.forget([...keys.keys()]) },
        });
      }
    };

    PT.panel.show({
      owner: 'attach',
      anchor: PT.editor.find(),
      title: PT.describe.attachTitle(rows, flagged.map((r) => r.file.name)),
      items: rows.map((r) => ({ ...r, preview: `${r.preview}  →  ${r.tag}` })),
      note: [
        `The ${many ? 'files' : 'file'} on your computer ${many ? "aren't" : "isn't"} changed.`,
        ...(clean.length ? [` ${clean.join(', ')} ${clean.length > 1 ? 'are' : 'is'} attached as normal.`] : []),
      ],
      actions: [
        { label: many ? 'Attach redacted copies' : 'Attach redacted copy', key: 'Enter', style: 'primary', run: () => finish('redact') },
        { label: many ? 'Remove files' : 'Remove file', key: 'Esc', style: 'secondary', run: () => finish('remove') },
        { label: 'Attach anyway', style: 'quiet', run: () => finish('anyway') },
      ],
      onEscape: () => finish('remove'),
      waits: true,
    });
  }

  const checkable = (list) => {
    const files = [...(list || [])];
    return files.some((f) => PT.files.isCheckable(f)) ? files : null;
  };

  // Hands files to a file input as if the user had picked them.
  function giveToInput(input, files) {
    input.files = transfer(files).files;
    if (!files.length || !input.isConnected) return;
    dispatch(input, new Event('input', { bubbles: true, composed: true }));
    dispatch(input, new Event('change', { bubbles: true }));
  }

  // File picker: the input fires input, then change, in one task. Both are
  // held, and the input is emptied at once so no other script can read the
  // files. Each pick is held on its own, so picking again while a panel is
  // open checks the new files too.
  function onPick(e) {
    const input = e.composedPath()[0];
    if (!(input instanceof HTMLInputElement) || input.type !== 'file' || ours.has(e)) return;
    if (e.type === 'change' && pairing.has(input)) {
      pairing.delete(input);
      return block(e);
    }
    const files = checkable(input.files);
    if (!files) return;
    block(e);
    if (e.type === 'input') {
      pairing.add(input);
      setTimeout(() => pairing.delete(input));
    }
    input.files = new DataTransfer().files;
    hold(files, (out) => giveToInput(input, out));
  }
  window.addEventListener('input', onPick, true);
  window.addEventListener('change', onPick, true);

  // Drag-and-drop: the drop is held and dispatched again with the files to
  // attach. A drop on a file input fills the input instead, since only a real
  // drop does that by itself. If no files are left, the site gets a
  // dragleave so its drop area closes.
  window.addEventListener('drop', (e) => {
    if (ours.has(e) || !e.dataTransfer) return;
    const files = checkable(e.dataTransfer.files);
    if (!files) return;
    block(e);
    const target = e.composedPath()[0];
    const at = { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, bubbles: true, cancelable: true, composed: true };
    hold(files, (out) => {
      if (target instanceof HTMLInputElement && target.type === 'file') return giveToInput(target, out);
      const to = target.isConnected ? target : document.body;
      if (!out.length) return dispatch(to, new DragEvent('dragleave', { ...at, dataTransfer: new DataTransfer() }));
      dispatch(to, new DragEvent('drop', { ...at, dataTransfer: transfer(out) }));
    });
  }, true);

  // Paste: pasted files are held and pasted again, with any text that came
  // with them; text-only pastes are not touched here (the message check
  // covers them). If the site doesn't take the text itself, it is inserted
  // as a plain paste would.
  window.addEventListener('paste', (e) => {
    if (ours.has(e) || !e.clipboardData) return;
    const files = checkable(e.clipboardData.files);
    if (!files) return;
    block(e);
    const target = e.composedPath()[0];
    const strings = e.clipboardData.types.filter((t) => t !== 'Files').map((t) => [t, e.clipboardData.getData(t)]);
    hold(files, (out) => {
      if (!out.length && !strings.length) return;
      const to = target.isConnected ? target : PT.editor?.find() || document.body;
      const dt = transfer(out);
      for (const [type, data] of strings) dt.setData(type, data);
      const paste = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
      dispatch(to, paste);
      const text = dt.getData('text/plain');
      if (!paste.defaultPrevented && text) {
        to.focus?.();
        document.execCommand('insertText', false, text);
      }
    });
  }, true);
})(globalThis);
