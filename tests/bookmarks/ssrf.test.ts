import { describe, expect, it } from "vitest";

import { fetchableUrl } from "@/lib/bookmarks/ssrf";

/** Which addresses the server may fetch for someone. A private one could show what runs beside it. */
describe("fetchableUrl", () => {
  it.each([
    "http://localhost:3000/", "http://localhost./", "http://printer.local/", "http://127.0.0.1/", "http://2130706433/", "http://10.1.2.3/", "http://172.20.0.1/", "http://192.168.1.1/", "http://169.254.169.254/latest",
    "http://[::1]:3000/", "http://[::]/", "http://[fd00::1]/", "http://[fe80::1]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:10.0.0.1]/",
    "file:///etc/passwd", "javascript:alert(1)", "not an address",
  ])("refuses %s", (url) => expect(fetchableUrl(url)).toBeNull());

  it.each(["https://example.com/a?b=1", "http://example.com/", "https://fcbarcelona.com/", "https://fdic.gov/", "https://february.com/", "https://feathericons.com/", "http://8.8.8.8/", "http://[2606:4700::1111]/"])("allows %s", (url) =>
    expect(fetchableUrl(url)?.href).toBe(url));
});
