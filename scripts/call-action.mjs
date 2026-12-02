// Development helper: invoke a server action as a signed-in user, the way the
// browser does, using the production build's action manifest.
//   node scripts/call-action.mjs <sessionToken> <exportedName> '<json input>' [pagePath]
// Prints the action's ActionResult (or the redirect it triggered).
import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3456";
const [, , token, name, json = "{}", page = "/dashboard"] = process.argv;
const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")).node;
const matches = Object.entries(manifest).filter(([, v]) => v.exportedName === name);
if (!matches.length) {
  console.error(`No server action named ${name}`);
  process.exit(2);
}
const [id] = matches[0];
const res = await fetch(BASE + page, {
  method: "POST",
  redirect: "manual",
  headers: {
    "Next-Action": id,
    "Content-Type": "text/plain;charset=UTF-8",
    Accept: "text/x-component",
    Origin: BASE,
    cookie: `klasio_session=${token}`,
  },
  body: JSON.stringify([JSON.parse(json)]),
});
const text = await res.text();
const redirect = res.headers.get("x-action-redirect");
if (redirect) {
  console.log(JSON.stringify({ redirect: redirect.split(";")[0] }));
  process.exit(0);
}
// The action result is the flight row that carries "ok".
const row = text.split("\n").find((l) => /"ok":(true|false)/.test(l));
console.log(row ? row.slice(row.indexOf(":") + 1) : `HTTP ${res.status}: ${text.slice(0, 300)}`);
