/** Token-shaped strings: never carried into a to-do, so a key pasted into a card is not shown. */
const SECRETISH = /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[abprs]|apify_api|AKIA)[-_][A-Za-z0-9_-]{10,}\b|(?:AKIA|ASIA)[0-9A-Z]{16}|\b[A-Za-z0-9_-]{32,}\b/g;

/** Any scheme://rest token up to whitespace, so a quote or backtick inside a password does not end it. */
const SCHEME_TOKEN = /\b([a-z][a-z0-9+.-]*:\/\/)(\S+)/gi;
/** The narrower link shape: stops at wrapping punctuation ( ) > ] " ' ` that sits around a link. */
export const LINK_SPLIT = /([a-z][a-z0-9+.-]*:\/\/[^\s)>\]"'`]+)/i;

/** A host right after the userinfo @: dotted (db.example.invalid) or a bare name with a port (localhost:5432). */
const HOST_AFTER_AT = /^(?:[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?=[:/?#]|$)|[A-Za-z0-9-]+(?=:\d))/;
/**
 * user:password@ goes. With user: (not host:port) the password runs to the last @ that is followed by a host, so any
 * character in it (/ ? # @ a quote) stays inside. Without a password, user@ counts only before the first / ? or #,
 * so an @ further down a path (npmjs.com/package/@types, medium.com/@name) is not userinfo.
 */
const stripUserinfo = (text: string): string =>
  text.replace(SCHEME_TOKEN, (m, scheme: string, rest: string) => {
    if (/^[^/@:?#]+:(?!\d+(?:[/?#]|$))/.test(rest)) {
      for (let at = rest.lastIndexOf("@"); at > 0; at = rest.lastIndexOf("@", at - 1)) {
        if (HOST_AFTER_AT.test(rest.slice(at + 1))) return scheme + rest.slice(at + 1);
      }
    }
    const authority = rest.split(/[/?#]/, 1)[0] ?? "";
    const at = authority.lastIndexOf("@");
    return at < 0 ? m : scheme + rest.slice(at + 1);
  });

export const hide = (t: string, mark = "[hidden]"): string => t.replace(SECRETISH, mark);

/** A readable slug (lowercase words joined by hyphens, e.g. managing-your-personal-access-tokens) is a page name, not a token, unless it starts like a key (sk-...). */
const SLUG = /^(?!(?:sk|pk|rk|ghp|gho|xox[abprs])-)[a-z]+(?:-[a-z]+)+$/;
const hideSegment = (seg: string): string => (SLUG.test(seg) ? seg : hide(seg, "hidden"));

const SECRET_KEY = /token|key|secret|pass|pwd|sig|code|auth|session|sid$|jwt|cred|bearer|ticket|otp|hmac|(?:^|[_-])(?:pw|pin)$/i;
/** undefined when the %-escapes are malformed: such a pair cannot be read, so it is dropped (fails closed). */
const decode = (s: string): string | undefined => {
  try {
    return decodeURIComponent(s);
  } catch {
    return undefined;
  }
};
/** A key=value pair is kept unless its name says secret, its value is token-shaped or nests a query, or it cannot be decoded. */
const safePair = (pair: string): boolean => {
  const eq = pair.indexOf("=");
  const key = decode(eq < 0 ? pair : pair.slice(0, eq));
  const value = eq < 0 ? "" : decode(pair.slice(eq + 1));
  if (key === undefined || value === undefined) return false;
  // A value holding its own query, hash or userinfo (next=https://y/cb?token=...) could carry a secret inside: drop it.
  if (/[?=&#@]/.test(value) || key.includes("@")) return false; // a key with an @ is a password tail cut at ? or #
  return !SECRET_KEY.test(key) && hide(value) === value && hide(pair) === pair;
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
  const route = (q < 0 ? h : h.slice(0, q)).split("/").map(cleanSegment).join("/");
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
