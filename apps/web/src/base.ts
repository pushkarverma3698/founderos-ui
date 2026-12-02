/** The path the app is served under: "" at the root, "/demo" for the public demo (vite base "/demo/"). */
export const BASE: string = import.meta.env.BASE_URL.replace(/\/$/, "");

/** An in-app absolute path ("/api/x", "/decide") under the base. Full URLs pass through. */
export function url(path: string): string {
  return path.startsWith("/") && !path.startsWith("//") ? BASE + path : path;
}

/** The current pathname without the base, so the demo routes like the private app. "/demo/" is "/". */
export function appPath(pathname: string): string {
  if (BASE && (pathname === BASE || pathname.startsWith(BASE + "/"))) return pathname.slice(BASE.length) || "/";
  return pathname;
}
