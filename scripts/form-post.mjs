// Development helper: submit a server-action form the way a browser without
// JavaScript would (progressive enhancement), to test actions end to end.
//   node scripts/form-post.mjs <pagePath> <formIndex> key=value ... [--cookie=...]
const BASE = process.env.BASE ?? "http://localhost:3456";
const [, , page, formIndexRaw, ...rest] = process.argv;
const cookieArg = rest.find((r) => r.startsWith("--cookie="));
const cookie = cookieArg ? cookieArg.slice(9) : "";
const fields = rest.filter((r) => !r.startsWith("--")).map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]);

const html = await (await fetch(BASE + page, { headers: cookie ? { cookie } : {} })).text();
const forms = [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)];
const form = forms[Number(formIndexRaw ?? 0)];
if (!form) {
  console.error(`No form #${formIndexRaw} on ${page} (found ${forms.length})`);
  process.exit(1);
}
const fd = new FormData();
for (const m of form[1].matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
  const name = /name="([^"]*)"/.exec(m[0])?.[1];
  const value = /value="([^"]*)"/.exec(m[0])?.[1] ?? "";
  if (name) fd.append(name.replace(/&amp;/g, "&"), value.replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
}
for (const [k, v] of fields) {
  fd.delete(k);
  fd.append(k, v);
}
const res = await fetch(BASE + page, { method: "POST", body: fd, redirect: "manual", headers: { ...(cookie ? { cookie } : {}), origin: BASE } });
const body = await res.text();
console.log("status", res.status, "location", res.headers.get("location") ?? "-");
const set = res.headers.getSetCookie?.() ?? [];
for (const c of set) console.log("set-cookie", c.split(";")[0].slice(0, 60));
const toast = body.match(/"error":"([^"]+)"/)?.[1];
if (toast) console.log("error:", toast);
