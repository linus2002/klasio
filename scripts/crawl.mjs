// Development helper: crawl the app as a signed-in user and report broken links.
//   node scripts/crawl.mjs <sessionToken> [startPath] [maxPages]
// Follows same-origin <a href> links found in server-rendered HTML.
const BASE = process.env.BASE ?? "http://localhost:3456";
const [, , token, start = "/dashboard", maxRaw = "250"] = process.argv;
const max = Number(maxRaw);
const headers = token ? { cookie: `klasio_session=${token}` } : {};
const seen = new Map(); // path -> { status, from, issue }
const queue = [[start, "(start)"]];
const skip = /^\/(api\/files|api\/calendar|_next|images|sw\.js|manifest)|^\/calendar\?(?!view=(month|week|day|agenda)&date=2026-12-02$)/;

const norm = (href, from) => {
  try {
    const u = new URL(href, BASE + from);
    if (u.origin !== BASE) return null;
    return u.pathname + u.search;
  } catch {
    return null;
  }
};

while (queue.length && seen.size < max) {
  const [path, from] = queue.shift();
  if (seen.has(path) || skip.test(path)) continue;
  let status = 0;
  let html = "";
  let location = "";
  try {
    const res = await fetch(BASE + path, { headers, redirect: "manual" });
    status = res.status;
    location = res.headers.get("location") ?? "";
    if ((res.headers.get("content-type") ?? "").includes("text/html")) html = await res.text();
  } catch (e) {
    status = -1;
  }
  let issue = "";
  if (status >= 500 || status === -1) issue = "server error";
  else if (status === 404) issue = "404";
  else if (html.includes("NEXT_HTTP_ERROR_FALLBACK;404")) issue = "not-found page";
  else if (/digest|Application error/.test(html) && html.includes("Something went wrong")) issue = "error boundary";
  else if (status >= 300 && status < 400) issue = `redirect → ${location}`;
  else if (html.includes("denied=1")) issue = "access denied redirect";
  seen.set(path, { status, from, issue });
  if (location && status >= 300 && status < 400) {
    const n = norm(location, path);
    if (n && !seen.has(n)) queue.push([n, path]);
  }
  for (const m of html.matchAll(/<a\b[^>]*\shref="([^"#]+)/g)) {
    const n = norm(m[1].replace(/&amp;/g, "&"), path);
    if (n && !seen.has(n)) queue.push([n, path]);
  }
}

const problems = [...seen.entries()].filter(([, v]) => v.issue && !v.issue.startsWith("redirect"));
const redirects = [...seen.entries()].filter(([, v]) => v.issue.startsWith("redirect"));
console.log(`crawled ${seen.size} pages`);
for (const [p, v] of problems) console.log(`PROBLEM ${v.status} ${p} — ${v.issue} (linked from ${v.from})`);
for (const [p, v] of redirects) console.log(`REDIRECT ${v.status} ${p} — ${v.issue} (linked from ${v.from})`);
