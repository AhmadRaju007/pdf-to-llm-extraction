const DEFAULT_WIDTH = 1280;

type ChangeListener = (event: MediaQueryListEvent) => void;

type Registration = {
  query: string;
  list: MediaQueryList;
  listeners: Set<ChangeListener>;
  lastMatches: boolean;
};

let viewportWidth = DEFAULT_WIDTH;
let prefersDark = false;
const registrations = new Set<Registration>();

function evaluateQuery(query: string): boolean {
  const normalized = query.toLowerCase();
  if (normalized.includes('prefers-color-scheme: dark')) return prefersDark;

  const minWidth = /\(min-width:\s*(\d+(?:\.\d+)?)px\)/.exec(normalized);
  const maxWidth = /\(max-width:\s*(\d+(?:\.\d+)?)px\)/.exec(normalized);
  if (!minWidth && !maxWidth) return false;
  if (minWidth && viewportWidth < Number(minWidth[1])) return false;
  if (maxWidth && viewportWidth > Number(maxWidth[1])) return false;
  return true;
}

function notifyListeners() {
  for (const registration of registrations) {
    const matches = evaluateQuery(registration.query);
    if (matches === registration.lastMatches) continue;
    registration.lastMatches = matches;
    const event = { matches, media: registration.query } as MediaQueryListEvent;
    for (const listener of registration.listeners) listener(event);
  }
}

function createMediaQueryList(query: string): MediaQueryList {
  const listeners = new Set<ChangeListener>();
  const list = {
    media: query,
    onchange: null,
    get matches() {
      return evaluateQuery(query);
    },
    addEventListener: (type: string, listener: ChangeListener) => {
      if (type === 'change') listeners.add(listener);
    },
    removeEventListener: (type: string, listener: ChangeListener) => {
      if (type === 'change') listeners.delete(listener);
    },
    addListener: (listener: ChangeListener) => listeners.add(listener),
    removeListener: (listener: ChangeListener) => listeners.delete(listener),
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  registrations.add({ query, list, listeners, lastMatches: evaluateQuery(query) });
  return list;
}

export function installMatchMedia() {
  window.matchMedia = createMediaQueryList;
}

export function setTestViewportWidth(width: number) {
  viewportWidth = width;
  notifyListeners();
}

export function setPrefersDark(value: boolean) {
  prefersDark = value;
  notifyListeners();
}

export function resetViewport() {
  viewportWidth = DEFAULT_WIDTH;
  prefersDark = false;
  registrations.clear();
}
