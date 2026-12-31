/**
 * SSRF guard shared by the server-side bookmark fetchers (metadata + image
 * proxy). Rejects hosts that could reach internal infrastructure.
 */
function isBlockedHost(host: string): boolean {
  // A trailing dot names the same host.
  const h = host.toLowerCase().replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  // IPv6, which `URL` writes in brackets: this machine, private networks, and IPv4 in IPv6 form.
  if (/^\[?(::|fe[89ab][0-9a-f]:|f[cd][0-9a-f]{2}:)/.test(h)) return true;
  // IPv4 private / loopback / link-local ranges.
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = ipv4.slice(1).map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true; // link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

/** A web address that may be fetched: http or https, and not a private host. */
export function fetchableUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return (url.protocol === "http:" || url.protocol === "https:") && !isBlockedHost(url.hostname) ? url : null;
  } catch {
    return null;
  }
}
