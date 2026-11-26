// SPDX-License-Identifier: GPL-3.0-or-later
// CPAB's own scriptlets. Registered in the page's main world at document start, right after one list's
// data file, which leaves its rules on the window for this script alone. Nothing of the page has run
// yet, so the natives below are the page's real ones. No extension API exists in this world: switches
// and paused sites are handled by registration. This script sends, stores and logs nothing.
(() => {
  const KEY = '__cpabScriptlets';
  const { defineProperty, getOwnPropertyDescriptor, hasOwn } = Object;
  const { apply } = Reflect;
  const NativeRegExp = RegExp;
  const NativeString = String;
  const NativeNumber = Number;
  const NativeReferenceError = ReferenceError;
  const NativeURL = URL;
  const toText = Function.prototype.toString;
  const test = RegExp.prototype.test;
  const includes = String.prototype.includes;

  const table = self[KEY];
  delete self[KEY];
  if (!table || typeof table !== 'object') return;

  // An about:blank or srcdoc frame has no host of its own, so the origin it inherits names the site.
  let host;
  try {
    host = new NativeURL(self.origin).hostname;
  } catch {
    return;
  }

  const isObject = (value) => (typeof value === 'object' && value !== null) || typeof value === 'function';
  const noop = () => {};

  // A plain text to look for, or /a regular expression/.
  const matcher = (needle) => {
    if (needle.length > 1 && needle.startsWith('/') && needle.endsWith('/')) {
      const pattern = new NativeRegExp(needle.slice(1, -1));
      return (text) => apply(test, pattern, [text]);
    }
    return (text) => apply(includes, text, [needle]);
  };

  const handlerText = (handler) => {
    try {
      return typeof handler === 'function' ? apply(toText, handler, []) : NativeString(handler);
    } catch {
      return '';
    }
  };

  // Runs `leaf` on the object at the end of a property chain, now if the chain exists and again each
  // time the page assigns an object along it. A property the page's platform defines is never replaced.
  const onChain = (owner, [name, ...rest], leaf) => {
    if (!rest.length) {
      try {
        leaf(owner, name);
      } catch {
        // The property can't be redefined: leave it.
      }
      return;
    }
    let value;
    try {
      value = owner[name];
    } catch {
      return;
    }
    if (isObject(value)) onChain(value, rest, leaf);
    const current = getOwnPropertyDescriptor(owner, name);
    if (current && (!current.configurable || current.get || current.set)) return;
    defineProperty(owner, name, {
      configurable: true,
      enumerable: current ? current.enumerable : true,
      get: () => value,
      set(next) {
        value = next;
        try {
          if (isObject(next)) onChain(next, rest, leaf);
        } catch {
          // A frozen object: the page's own assignment still works.
        }
      },
    });
  };

  const constants = {
    true: () => true,
    false: () => false,
    null: () => null,
    undefined: () => undefined,
    0: () => 0,
    1: () => 1,
    "''": () => '',
    noopFunc: () => function () {},
    trueFunc: () => function () { return true; },
    falseFunc: () => function () { return false; },
    emptyArr: () => [],
    emptyObj: () => ({}),
  };

  const timers = (name) => (needle, delay) => {
    const native = self[name];
    const matches = matcher(needle);
    const wanted = delay === undefined ? undefined : NativeNumber(delay);
    self[name] = function (handler, ms) {
      // A real timer with nothing in it, so the page still gets an ID it can clear.
      if (matches(handlerText(handler)) && (wanted === undefined || NativeNumber(ms) === wanted)) return apply(native, this, [noop, ms]);
      return apply(native, this, arguments);
    };
  };

  const scriptlets = {
    'set-constant': (chain, value) => {
      if (!hasOwn(constants, value)) return;
      const constant = constants[value]();
      onChain(self, chain.split('.'), (owner, name) => defineProperty(owner, name, {
        configurable: false,
        get: () => constant,
        set: noop,
      }));
    },
    'abort-on-property-read': (chain) => {
      onChain(self, chain.split('.'), (owner, name) => defineProperty(owner, name, {
        configurable: false,
        get() {
          throw new NativeReferenceError();
        },
        set: noop,
      }));
    },
    'no-setTimeout-if': timers('setTimeout'),
    'no-setInterval-if': timers('setInterval'),
    'addEventListener-defuser': (type, handler = '') => {
      const proto = EventTarget.prototype;
      const native = proto.addEventListener;
      const typeMatches = matcher(type);
      const handlerMatches = matcher(handler);
      proto.addEventListener = function (eventType, listener) {
        if (typeMatches(NativeString(eventType)) && handlerMatches(handlerText(listener))) return undefined;
        return apply(native, this, arguments);
      };
    },
  };

  const labels = host.split('.');
  for (let start = 0; start < labels.length; start += 1) {
    const site = labels.slice(start).join('.');
    if (!hasOwn(table, site) || !Array.isArray(table[site])) continue;
    for (const [name, ...args] of table[site]) {
      if (!hasOwn(scriptlets, name)) continue;
      try {
        scriptlets[name](...args);
      } catch {
        // One rule that can't apply on this page never stops the others.
      }
    }
  }
})();
