// Runs an extension script (a classic script, not a module) in a fresh VM
// context with a fake `chrome` global, so it can be tested in Node.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');

function createFakeChrome() {
  const installedListeners = [];
  const messageListeners = [];
  const store = new Map();
  const opened = []; // tabs opened
  const perTab = new Map(); // tabId -> { icon, title } set for that tab
  const setFor = (tabId, values) => perTab.set(tabId, { ...perTab.get(tabId), ...values });
  return {
    installedListeners,
    messageListeners,
    store,
    opened,
    perTab,
    // Delivers a message as Chrome would and resolves with the reply.
    send(message, sender = { id: 'test-extension' }) {
      return new Promise((resolve) => {
        let async = false;
        for (const fn of messageListeners) if (fn(message, sender, resolve) === true) async = true;
        if (!async) resolve(undefined);
      });
    },
    tabs: {
      create: async (props) => { opened.push(props); return { id: 100 + opened.length, ...props }; },
    },
    action: {
      setIcon: async ({ tabId, path }) => setFor(tabId, { icon: path }),
      setTitle: async ({ tabId, title }) => setFor(tabId, { title }),
    },
    runtime: {
      id: 'test-extension',
      getURL: (p) => `chrome-extension://test-extension/${p}`,
      onInstalled: { addListener: (fn) => installedListeners.push(fn) },
      onMessage: { addListener: (fn) => messageListeners.push(fn) },
    },
    storage: {
      local: {
        clear: async () => store.clear(),
        get: async (keys) => {
          const wanted = keys == null ? [...store.keys()] : [].concat(keys);
          return Object.fromEntries(wanted.filter((k) => store.has(k)).map((k) => [k, store.get(k)]));
        },
        set: async (items) => {
          for (const [k, v] of Object.entries(items)) store.set(k, v);
        },
      },
    },
  };
}

function loadExtensionScript(relativePath, chrome = createFakeChrome()) {
  const file = path.join(ROOT, relativePath);
  const context = vm.createContext({ chrome, console });
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  return { chrome, context };
}

module.exports = { createFakeChrome, loadExtensionScript };
