// Worklet runtimes start with a bare global: three.js needs a few web
// globals on top of what react-native-worklets provides
// (fetch, Blob, TextEncoder/Decoder).

const URL_RE = /^([a-z][a-z0-9+.-]*:)(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/i;

// Minimal WHATWG-ish URL: enough for transformers.js' isValidUrl / path
// joining (protocol, host, href checks and relative resolution).
class MiniURL {
  protocol = '';
  host = '';
  hostname = '';
  port = '';
  pathname = '';
  search = '';
  hash = '';

  constructor(input: string, base?: string | MiniURL) {
    let s = String(input);
    if (!URL_RE.test(s)) {
      if (base === undefined) throw new TypeError(`Invalid URL: ${s}`);
      const b = typeof base === 'string' ? new MiniURL(base) : base;
      if (s.startsWith('//')) s = b.protocol + s;
      else if (s.startsWith('/')) s = `${b.origin}${s}`;
      else if (s.startsWith('?')) s = `${b.origin}${b.pathname}${s}`;
      else s = `${b.origin}${b.pathname.replace(/[^/]*$/, '')}${s}`;
    }
    const m = URL_RE.exec(s)!;
    this.protocol = (m[1] ?? '').toLowerCase();
    this.host = m[2] ?? '';
    const [hostname, port] = this.host.split(':');
    this.hostname = hostname ?? '';
    this.port = port ?? '';
    this.pathname = normalizePath(m[3] || (this.host ? '/' : ''));
    this.search = m[4] ?? '';
    this.hash = m[5] ?? '';
  }
  get origin() {
    return this.host ? `${this.protocol}//${this.host}` : 'null';
  }
  get href() {
    return `${this.host ? `${this.protocol}//${this.host}` : this.protocol}${this.pathname}${this.search}${this.hash}`;
  }
  get searchParams() {
    const map = new Map<string, string>();
    for (const kv of this.search.replace(/^\?/, '').split('&').filter(Boolean)) {
      const [k, v = ''] = kv.split('=');
      map.set(decodeURIComponent(k ?? ''), decodeURIComponent(v));
    }
    return { get: (k: string) => map.get(k) ?? null, has: (k: string) => map.has(k) };
  }
  toString() {
    return this.href;
  }
  toJSON() {
    return this.href;
  }
  static createObjectURL(): string {
    throw new Error('URL.createObjectURL is not available in this runtime');
  }
  static revokeObjectURL() {}
  static canParse(u: string, b?: string) {
    try {
      new MiniURL(u, b);
      return true;
    } catch {
      return false;
    }
  }
}

function normalizePath(p: string) {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '..') out.pop();
    else if (seg !== '.') out.push(seg);
  }
  return out.join('/');
}

export function installWorkletPolyfills() {
  const g = globalThis as Record<string, unknown>;
  if (g.self === undefined) g.self = g;
  if (g.window === undefined) g.window = undefined;
  if (typeof g.URL !== 'function') g.URL = MiniURL;
  // three's WebGPU backend type-checks pass encoders with
  // `instanceof GPURenderBundleEncoder`; worklet runtimes don't expose the
  // WebGPU interface classes. No render bundles are used here.
  if (typeof g.GPURenderBundleEncoder !== 'function') g.GPURenderBundleEncoder = class GPURenderBundleEncoder {};
}
