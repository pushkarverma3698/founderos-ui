/** Token-shaped strings: never carried into a to-do, so a key pasted into a card is not shown. */
const SECRETISH = /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[abprs]|apify_api|AKIA)[-_][A-Za-z0-9_-]{10,}\b|(?:AKIA|ASIA)[0-9A-Z]{16}|\b[A-Za-z0-9_-]{32,}\b/g;

/** Any scheme://rest token up to whitespace, so a quote or backtick inside a password does not end it. */
const SCHEME_TOKEN = /\b([a-z][a-z0-9+.-]*:\/\/)(\S+)/gi;
/** The narrower link shape: stops at wrapping punctuation ( ) > ] " ' ` that sits around a link. */
export const LINK_SPLIT = /([a-z][a-z0-9+.-]*:\/\/[^\s)>\]"'`]+)/i;

/** A host right after the userinfo @: dotted (db.example.invalid) or a name with a port (localhost:5432). */
const HOST_AFTER_AT = /^(?:[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?=[:/?#]|$)|[A-Za-z0-9-]+(?=:\d))/;
/** A bare name (localhost, an internal host) with no dot and no port: only used when no dotted host or host:port follows an @. */
const BARE_AFTER_AT = /^[A-Za-z0-9-]+(?=[/?#]|$)/;
/** The text up to an @ ends inside a query value (?email=me@...): that @ is not the userinfo one. */
const IN_QUERY = /[?#&][^?#&/]*=[^?#&]*$/;
/**
 * The index in rest where the real host starts, for a user:password@host link, or -1. The password may hold / ? # @, so
 * an @ inside a query value after an earlier host (an email in ?email=) is skipped. One host-like @ left: it wins. Two or
 * more: AMBIGUOUS. With none, the last @ followed by a bare name wins. A host:port link whose only host-like @ is in its
 * query has no userinfo.
 */
const hostStart = (rest: string, portLike: boolean): number => {
  const hosts: number[] = [];
  let bare = -1;
  for (let at = rest.indexOf("@"); at >= 0; at = rest.indexOf("@", at + 1)) {
    const after = rest.slice(at + 1);
    if (HOST_AFTER_AT.test(after)) hosts.push(at + 1);
    else if (BARE_AFTER_AT.test(after)) bare = at + 1;
  }
  if (hosts.length === 0) return bare;
  let k = hosts.length - 1;
  while (k > 0 && IN_QUERY.test(rest.slice(hosts[k - 1], (hosts[k] ?? 0) - 1))) k--;
  // Two hosts outside a query: a password holding @host/ or an @handle.with.dots in the path. Either reading can be wrong.
  if (k > 0) return AMBIGUOUS;
  const first = hosts[0] ?? -1;
  return portLike && IN_QUERY.test(rest.slice(0, first - 1)) ? -1 : first;
};
const AMBIGUOUS = -2;
/**
 * A user:digits... or host:port... link (rest) where an @ may be userinfo: the reading user:password@host and the reading
 * host:port/path-with-@ cannot be told apart, so the link is hidden whole (no password text, no link to a wrong host).
 * Not ambiguous: an email in a query value (me@x.invalid&..), an @name at a path segment start after a bare name
 * (host:3000/node_modules/@types/x), and a digit-only segment before a dotted host after a non-host user (u:1234/5@host.invalid). A name@dotted segment (jenkins:8080/a/me@x.invalid) is ambiguous.
 */
const portAmbiguous = (rest: string, hostLike: boolean): boolean => {
  const noPath = /^[^/@:?#]+:\d+[?#]/.test(rest);
  for (let at = rest.indexOf("@"); at >= 0; at = rest.indexOf("@", at + 1)) {
    const after = rest.slice(at + 1);
    const dotted = HOST_AFTER_AT.test(after);
    const bare = !dotted && BARE_AFTER_AT.test(after);
    if (!dotted && !bare) continue;
    const prev = rest[at - 1] ?? "";
    if (IN_QUERY.test(rest.slice(0, at))) {
      if (/^[A-Za-z0-9.-]+\//.test(after)) return true; // a host then a path: not an email
      if (noPath && !hostLike) return true; // u:12?k=v@host.invalid: no path, so a password cut at ? reads the same as a query
    } else if (dotted ? hostLike || prev === "/" || prev === "#" || !/^\d*$/.test(/[^/#]*$/.exec(rest.slice(0, at))?.[0] ?? "") : prev !== "/" && prev !== "#") return true;
  }
  return false;
};
/**
 * user:password@ goes. With user: (not host:port) the password runs to the host @ (see hostStart), so any character in it
 * (/ ? # @ a quote) goes with it. host:8080/path is a port, unless a dotted host follows an @ (u:1234/5@host.invalid).
 * Without a password, user@ counts only before the first / ? or #, so an @ further down a path (npmjs.com/package/@types,
 * medium.com/@name) is not userinfo.
 */
const stripUserinfo = (text: string): string =>
  text.replace(SCHEME_TOKEN, (m, scheme: string, rest: string) => {
    if (/^[^/@:?#]+:/.test(rest)) {
      const portLike = /^[^/@:?#]+:\d+(?:[/?#]|$)/.test(rest);
      const at = hostStart(rest, portLike);
      // Ambiguous userinfo: the whole link goes (fails closed: no password shown, no link to a wrong host).
      if (at === AMBIGUOUS && !(portLike && (rest.slice(0, rest.indexOf(":")).includes(".") || /^localhost:/i.test(rest)))) return "[link hidden]";
      // host.example:8080/... or localhost:8080/... is a host and port, not user:password: a later @ (an email in the query) is not userinfo.
      const user = rest.slice(0, rest.indexOf(":"));
      const hostLike = portLike && (user.includes(".") || user.toLowerCase() === "localhost");
      if (portLike && portAmbiguous(rest, hostLike)) return "[link hidden]";
      if (at > 0 && !hostLike && (!portLike || HOST_AFTER_AT.test(rest.slice(at)))) return scheme + rest.slice(at);
    }
    const authority = rest.split(/[/?#]/, 1)[0] ?? "";
    const at = authority.lastIndexOf("@");
    return at < 0 ? m : scheme + rest.slice(at + 1);
  });

export const hide = (t: string, mark = "[hidden]"): string => t.replace(SECRETISH, mark);

/** A readable slug (lowercase words joined by hyphens, e.g. managing-your-personal-access-tokens) is a page name, not a token, unless it starts like a key (sk-...). */
const SLUG = /^(?!(?:sk|pk|rk|ghp|gho|xox[abprs])-)[a-z]+(?:-[a-z]+)+$/;
const hideSegment = (seg: string): string => (SLUG.test(seg) ? seg : hide(seg, "hidden"));

/** Whole name parts (split on _ - . and camelCase) that say secret; authuser, design, signup, author and country_code are not. */
const SECRET_PARTS = new Set([
  "token", "tokens", "key", "keys", "secret", "secrets", "pass", "passwd", "password", "pwd", "pw", "pin", "sig", "signature", "auth", "authorization",
  "session", "sessionid", "sid", "jwt", "cred", "creds", "credential", "credentials", "bearer", "ticket", "otp", "hmac", "apikey", "passcode", "oauth", "nonce",
]);
/** Names that contain a secret-looking word but are ordinary deep-link params. Only these are let through the substring rule. */
const SAFE_NAMES = new Set(["authuser", "author", "authors", "authorid", "author_id", "design", "designs", "designer", "signup", "signin", "sign_up", "sign_in", "keyword", "keywords", "monkey"]);
const SAFE_CODE = /^(?:country|zip|postal|post|lang|language|locale|currency|region|area|state|promo|color|colour|status|product|item|sku)[_-]?code$/i;
/** Secret unless it is a known ordinary name: a whole secret part, or (fail closed) beta's substring rule. */
const secretKey = (name: string): boolean => {
  if (name.split(/[_.-]|(?<=[a-z0-9])(?=[A-Z])/).some((p) => SECRET_PARTS.has(p.toLowerCase()))) return true;
  if (SAFE_NAMES.has(name.toLowerCase()) || SAFE_CODE.test(name)) return false;
  return /token|key|secret|pass|pwd|sig|code|auth|session|sid$|jwt|cred|bearer|ticket|otp|hmac|nonce/i.test(name);
};
/** Decoded until stable (a double-encoded nested link reads as one); undefined when malformed or still encoded after 5 rounds, so the pair is dropped (fails closed). */
const decode = (s: string): string | undefined => {
  let cur = s;
  for (let i = 0; i < 5; i++) {
    let next: string;
    try {
      next = decodeURIComponent(cur);
    } catch {
      // allow-failopen: a throw after a good pass is a literal % that the last decode produced (100%25 -> 100%); the value is
      // still checked for secret shape and nested queries by safePair. Malformed on the first pass: unreadable, dropped.
      // A still-encoded ? = & # or @ in cur means a nested layer is half-decoded (a bad escape at the end): dropped.
      return i === 0 || /%(?:3f|3d|26|23|40)/i.test(cur) ? undefined : cur;
    }
    if (next === cur) return cur;
    cur = next;
  }
  return undefined;
};
/** A key=value pair is kept unless its name says secret, its value is token-shaped or nests a query, or it cannot be decoded. */
const safePair = (pair: string): boolean => {
  const eq = pair.indexOf("=");
  const key = decode(eq < 0 ? pair : pair.slice(0, eq));
  const value = eq < 0 ? "" : decode(pair.slice(eq + 1));
  if (key === undefined || value === undefined) return false;
  if (eq < 0 && !/^[a-z]+$/.test(key)) return false; // a valueless part (?9f8e7d6c5b4a) is a token unless a plain word (?edit, ?raw)
  // A value holding its own query, hash or userinfo (next=https://y/cb?token=...) could carry a secret inside: drop it.
  if (/[?=&#@]/.test(value) || key.includes("@")) return false; // a key with an @ is a password tail cut at ? or #
  return !secretKey(key) && hide(value) === value && hide(pair) === pair;
};
const safePairs = (qs: string, sep: string): string => qs.split(sep).filter((p) => p === "" || safePair(p)).filter(Boolean).join(sep);

/** One path segment: its name is hidden if token-shaped, its ;matrix=params are kept unless secret. */
const cleanSegment = (seg: string): string => {
  const [name = "", ...params] = seg.split(";");
  const kept = params.filter((p) => safePair(p));
  // A segment holding key=value pairs (a hash route like #/cb/access_token=...) is checked pair by pair, like a query.
  const shown = name.includes("=") ? safePairs(name, "&") || "hidden" : hideSegment(name);
  return [shown, ...kept].join(";");
};

/** Hosts whose links carry a long id (a doc id, a commit sha) right after these path words: the id is a page, not a secret, unless it starts like a key. */
const ID_PLACES: ReadonlyArray<[RegExp, RegExp]> = [
  [/^(?:docs|drive)\.google\.com$/i, /^(?:d|folders)$/],
  [/^github\.com$/i, /^(?:commit|blob|tree|pull)$/],
];
const KEY_PREFIX = /^(?:(?:sk|pk|rk|ghp|gho|github_pat|xox[abprs]|apify_api)[-_]|AKIA|ASIA)/;

const cleanPath = (path: string): string => {
  const segs = path.split("/");
  const host = segs[2] ?? "";
  const places = ID_PLACES.find(([h]) => h.test(host))?.[1];
  return segs
    .map((seg, i) => (places && i > 3 && places.test(segs[i - 1] ?? "") && /^[A-Za-z0-9_-]+$/.test(seg) && !KEY_PREFIX.test(seg) ? seg : cleanSegment(seg)))
    .join("/");
};

/** A hash is a route (/users?x=1) or params (access_token=...&state=ok) or a plain anchor. */
const cleanHash = (h: string): string => {
  // key=value before any / (access_token=ab/cd&state=ok): params, even when a value holds a /. A route starts with / or a word then /.
  if (/^[^/?]*=/.test(h)) return safePairs(h, "&");
  const q = h.indexOf("?");
  const segs = (q < 0 ? h : h.slice(0, q)).split("/");
  // From the first key=value segment on, the rest of the route is one pair list: a token holding / is hidden whole.
  const eq = segs.findIndex((x) => x.includes("="));
  const route = (eq < 0 ? segs.map(cleanSegment) : [...segs.slice(0, eq).map(cleanSegment), safePairs(segs.slice(eq).join("/"), "&") || "hidden"]).join("/");
  const qs = q < 0 ? "" : safePairs(h.slice(q + 1), "&");
  return qs ? `${route}?${qs}` : route;
};

/** A link keeps scheme, host, path, safe query params and a hash route. Secret-looking params, matrix params, user:password@ and token-shaped segments go. Trailing punctuation stays outside the link. */
export const cleanUrl = (url: string): string => {
  const [, link = url, tail = ""] = /^(.*?)([.,;:!]*)$/s.exec(url) ?? [];
  const hashAt = link.indexOf("#");
  const beforeHash = hashAt < 0 ? link : link.slice(0, hashAt);
  const hash = hashAt < 0 ? undefined : cleanHash(link.slice(hashAt + 1));
  const q = beforeHash.indexOf("?");
  const path = cleanPath(q < 0 ? beforeHash : beforeHash.slice(0, q));
  const qs = q < 0 ? "" : safePairs(beforeHash.slice(q + 1), "&");
  // No brackets in the hide mark: the link pattern stops at "]", so the link would be cut short.
  return path + (qs ? `?${qs}` : "") + (hash ? `#${hash}` : "") + tail;
};

/** Links lose secret params and credentials; everything else loses token-shaped strings. */
export const redact = (text: string): string =>
  stripUserinfo(text).split(LINK_SPLIT).map((part, i) => (i % 2 === 1 ? cleanUrl(part) : hide(part))).join("");
