export interface PluginHookPayload {
  [key: string]: unknown;
}

export interface PluginCommandEntry {
  id: string;
  label: string;
  icon?: string;
  location?: string;
  shortcut?: string;
}

export type PluginWorkerMsg =
  | { type: 'ready' }
  | { type: 'pong' }
  | { type: 'hook-done'; id: number }
  | { type: 'api-request'; id: number; op: string; args: unknown[] }
  | { type: 'register-command'; command: PluginCommandEntry }
  | { type: 'unregister-command'; commandId: string }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string }
  | { type: 'error'; message: string };

export type PluginMainMsg =
  | { type: 'ping' }
  | { type: 'hook'; name: string; payload: PluginHookPayload; id?: number }
  | { type: 'api-response'; id: number; ok: boolean; data?: unknown; error?: string }
  | { type: 'invoke-command'; commandId: string; payload?: PluginHookPayload };

export interface PluginEnvelope<T> {
  __onda: T;
}

export function wrapIntoWorker<T>(msg: T): PluginEnvelope<T> {
  return { __onda: msg };
}

export function readWorkerMsg(data: unknown): PluginWorkerMsg | null {
  const o = data as { __onda?: PluginWorkerMsg } | null;
  if (!o || typeof o !== 'object' || !o.__onda || typeof o.__onda.type !== 'string') return null;
  return o.__onda;
}

export function readMainMsg(data: unknown): PluginMainMsg | null {
  const o = data as { __onda?: PluginMainMsg } | null;
  if (!o || typeof o !== 'object' || !o.__onda || typeof o.__onda.type !== 'string') return null;
  return o.__onda;
}

export const PLUGIN_API_SHIM = [
  '(function(){',
  "  'use strict';",
  '  var MAX_WAIT = 45000;',
  '  var MAX_ARGS_BYTES = 100000;',
  '  var MAX_LOG_CHARS = 2000;',
  // Wzmocnienie (plan 7.1): klasyczny Worker może bezpośrednio użyć fetch/XHR/WebSocket i
  // ominąć allowlistę sieciową manifestu wymuszaną przez api.fetch. Zablokuj bezpośrednie
  // kanały zarówno na obiekcie globalnym, jak i jego prototypie — własne
  // niekonfigurowalne właściwości nie dają się usunąć, przesłonić ani przywrócić.
  //
  // `Worker`/`SharedWorker` MUSZĄ być tu również: bez tego plugin tworzy zagnieżdżony
  // worker z Blob URL (CSP dopuszcza `worker-src blob:`), a tam świeży global ma
  // natywny `fetch` — blokada na `self` nie chroni nowego kontekstu.
  '  var BLOCKED_GLOBALS = ["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","indexedDB","caches","Worker","SharedWorker","WebTransport","BroadcastChannel","RTCPeerConnection","RTCDataChannel"];',
  // Chromium trzyma te metody na `WorkerGlobalScope.prototype`, czyli dwa poziomy
  // nad `self`; blokada tylko bezpośredniego prototypu pozwalała obejść sandbox
  // przez `Object.getPrototypeOf(Object.getPrototypeOf(self)).fetch.call(...)`.
  // Idziemy po całym łańcuchu, zatrzymując się przed współdzielonym `Object.prototype`.
  '  var lockTarget = self;',
  '  var guardDepth = 0;',
  '  while (lockTarget && guardDepth < 8) {',
  '    var nextTarget = Object.getPrototypeOf(lockTarget);',
  // Nie zaśmiecamy `Object.prototype` (jedynego obiektu z prototypem null)
  // w żadnym realmie; `self` z prototypem null nadal blokujemy.
  '    if (!nextTarget && lockTarget !== self) break;',
  '    for (var bi = 0; bi < BLOCKED_GLOBALS.length; bi++) {',
  '      try { Object.defineProperty(lockTarget, BLOCKED_GLOBALS[bi], { value: undefined, writable: false, configurable: false }); } catch (e) { /* ignore */ }',
  '    }',
  '    lockTarget = nextTarget;',
  '    guardDepth++;',
  '  }',
  '  try { Object.defineProperty(navigator, "sendBeacon", { value: undefined, writable: false, configurable: false }); } catch (e) { /* ignore */ }',
  '  var pending = Object.create(null);',
  '  var nextReq = 1;',
  '  var MAX_SLOT_ITEMS = 8;',
  '  var MAX_SLOT_CHARS = 160;',
  '  function post(type, payload) {',
  '    try { self.postMessage({ __onda: Object.assign({ type: type }, payload || {}) }); } catch (e) { /* ignore */ }',
  '  }',
  '  function call(op, args) {',
  '    var serialized;',
  '    try { serialized = JSON.stringify(args || []); } catch (e) { serialized = null; }',
  "    if (serialized === null || serialized.length > MAX_ARGS_BYTES) { return Promise.reject(new Error('plugin-op-args-too-large')); }",
  '    return new Promise(function (resolve, reject) {',
  '      var id = nextReq++;',
  '      var timer = setTimeout(function () {',
  '        if (!pending[id]) return;',
  '        delete pending[id];',
  "        reject(new Error('plugin-op-timeout'));",
  '      }, MAX_WAIT);',
  '      pending[id] = { resolve: resolve, reject: reject, timer: timer };',
  "      post('api-request', { id: id, op: op, args: args });",
  '    });',
  '  }',
  '  function safeReport(err) {',
  '    var m = String(err && err.message ? err.message : err);',
  "    post('error', { message: m.slice(0, 1000) });",
  '  }',
  '  // Hooki i komendy często zwracają Promise (query/action/storage). Bez tego',
  '  // odrzucenie w łańcuchu było ciche i nie trafiało do zakładki Logi.',
  '  // Opcjonalne `done` pozwala hostowi doczekać się sprzątania przy app:stop.',
  '  function invokeSafely(fn, payload, done) {',
  '    function finish() { if (done) done(); }',
  '    try {',
  '      var result = fn(payload);',
  '      if (result && typeof result.then === "function") {',
  '        result.then(finish, function (err) { safeReport(err); finish(); });',
  '      } else { finish(); }',
  '    } catch (err) { safeReport(err); finish(); }',
  '  }',
  '  function filterSlotItems(items) {',
  '    if (!Array.isArray(items)) return [];',
  '    var out = [];',
  '    for (var i = 0; i < items.length && out.length < MAX_SLOT_ITEMS; i++) {',
  '      var it = items[i];',
  '      if (!it || typeof it !== "object") continue;',
  '      var label = String(it.label == null ? "" : it.label);',
  '      var value = String(it.value == null ? "" : it.value);',
  '      if (label.length > MAX_SLOT_CHARS) label = label.slice(0, MAX_SLOT_CHARS);',
  '      if (value.length > MAX_SLOT_CHARS) value = value.slice(0, MAX_SLOT_CHARS);',
  '      out.push({ label: label, value: value });',
  '    }',
  '    return out;',
  '  }',
  '  var hooks = Object.create(null);',
  '  var commands = Object.create(null);',
  '  var api = {',
  "    on: function (name, cb) { if (typeof name === 'string' && typeof cb === 'function') hooks[name] = cb; },",
  '    off: function (name) { delete hooks[name]; },',
  "    query: function (name, args) { return call('query', [name, args || {}]); },",
  "    action: function (name, args) { return call('action', [name, args || {}]); },",
  "    notify: function (opts) { return call('action', ['notify', opts || {}]); },",
  '    storage: {',
  "      keys: function () { return call('storage:keys', []); },",
  "      get: function (key) { return call('storage:get', [key]); },",
  "      set: function (key, value) { return call('storage:set', [key, value]); },",
  "      remove: function (key) { return call('storage:remove', [key]); }",
  '    },',
  '    settings: {',
  "      get: function (key) { return call('settings:get', [key]); },",
  "      set: function (key, value) { return call('settings:set', [key, value]); }",
  '    },',
  "    fetch: function (url, opts) { return call('fetch', [url, opts || {}]); },",
  "    visual: function (key, value) { return call('ui:set', [key, value || '']); },",
  '    ui: {',
  "      set: function (slot, items) { return call('ui:slot', [slot, filterSlotItems(items)]); },",
  "      clear: function (slot) { return call('ui:slot', [slot, []]); }",
  '    },',
  '    registerCommand: function (cmd) {',
  "      if (!cmd || typeof cmd.id !== 'string' || typeof cmd.label !== 'string') return function () {};",
  "      var entry = { id: cmd.id, label: cmd.label, icon: typeof cmd.icon === 'string' ? cmd.icon : undefined };",
  "      if (typeof cmd.location === 'string' && cmd.location.length <= 64) entry.location = cmd.location;",
  "      if (typeof cmd.shortcut === 'string' && cmd.shortcut.length <= 32) entry.shortcut = cmd.shortcut;",
  "      commands[cmd.id] = typeof cmd.action === 'function' ? cmd.action : null;",
  "      post('register-command', { command: entry });",
  '      return function () {',
  '        delete commands[cmd.id];',
  "        post('unregister-command', { commandId: cmd.id });",
  '      };',
  '    },',
  '    log: {',
  "      info: function (m) { post('log', { level: 'info', message: String(m).slice(0, MAX_LOG_CHARS) }); },",
  "      warn: function (m) { post('log', { level: 'warn', message: String(m).slice(0, MAX_LOG_CHARS) }); },",
  "      error: function (m) { post('log', { level: 'error', message: String(m).slice(0, MAX_LOG_CHARS) }); }",
  '    }',
  '  };',
  '  self.api = api;',
  '  var pendingHook = null;',
  '  self.onmessage = function (e) {',
  '    var o = e && e.data && e.data.__onda;',
  '    if (!o) return;',
  "    if (o.type === 'ping') {",
  "      post('pong', {});",
  "    } else if (o.type === 'api-response') {",
  '      var p = pending[o.id];',
  '      if (!p) return;',
  '      delete pending[o.id];',
  '      clearTimeout(p.timer);',
  "      if (o.ok) { p.resolve(o.data); } else { p.reject(new Error(o.error || 'plugin-op-failed')); }",
  "    } else if (o.type === 'hook') {",
  '      var cb = hooks[o.name];',
  '      var hookId = typeof o.id === "number" ? o.id : null;',
  '      var done = hookId === null ? null : function () { post("hook-done", { id: hookId }); };',
  '      if (cb) invokeSafely(cb, o.payload || {}, done);',
  '      else if (done) done();',
  "    } else if (o.type === 'invoke-command') {",
  '      var fn = commands[o.commandId];',
  '      if (fn) invokeSafely(fn, o.payload || {});',
  '    }',
  '  };',
  "  post('ready', {});",
  '  return api;',
  '})();'
].join('\n');

export function buildPluginWorkerCode(pluginCode: string): string {
  return PLUGIN_API_SHIM + '\n;(function () {\n' + pluginCode + '\n})();\n';
}
