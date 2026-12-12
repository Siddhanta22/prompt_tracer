// Runs an extension script (a classic script, not a module) in a fresh VM
// context with a fake `chrome` global, so it can be tested in Node.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');

function createFakeChrome() {
  const installedListeners = [];
  const store = new Map();
  return {
    installedListeners,
    store,
    runtime: {
      onInstalled: { addListener: (fn) => installedListeners.push(fn) },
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
