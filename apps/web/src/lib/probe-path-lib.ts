// Paths no route of the site can serve, which scanners probe: a dot-segment other than .well-known (/.env,
// /.git/config), or a server-script or config extension (/wp-login.php, /default.aspx, /backup.sql). Every page of the
// site is a static asset or a Worker route with neither, so src/server.ts answers these with the static not-found
// page instead of rendering it.
const PROBE_PATH =
  /(?:^|\/)\.(?!well-known(?:\/|$))[^/]*|\.(?:php\d?|aspx?|ashx|jspx?|cgi|pl|env|sql|bak|old|swp|ini|cfg|conf|log)$/i;

export function isProbePath(pathname: string): boolean {
  return PROBE_PATH.test(pathname);
}
