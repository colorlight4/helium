// UX debt tool · build. Produces:
//   dist/view.html        the card for the chat app, one file, nothing loaded from outside
//   dist/preview.html     the same card without a chat app, to click through in a browser
//   bundle/server/index.js + bundle/manifest.json + bundle/package.json   the installable bundle folder (pack with mcpb)
import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const out = (p, text) => writeFileSync(new URL(p, import.meta.url), text);
const file = (p) => fileURLToPath(new URL(p, import.meta.url));

// One version, written in five places. The build stops when they disagree.
const version = JSON.parse(read("package.json")).version;
const versionPlaces = {
  "manifest.json": JSON.parse(read("manifest.json")).version,
  "src/rules.js (TOOL_VERSION)": /TOOL_VERSION = "([^"]+)"/.exec(read("src/rules.js"))?.[1],
  "view/main-mcp.js (App version)": /version: "([^"]+)"/.exec(read("view/main-mcp.js"))?.[1],
  "view/main-mcp.js (diag card)": /card: "([^"]+)"/.exec(read("view/main-mcp.js"))?.[1],
};
const off = Object.entries(versionPlaces).filter(([, v]) => v !== version);
if (off.length) throw new Error(`package.json says version ${version}, but ` + off.map(([place, v]) => `${place} says ${v}`).join(" and ") + ". Write the same version in all five places.");
for (const dir of ["dist", "bundle", "bundle/server"]) mkdirSync(new URL(dir, import.meta.url), { recursive: true });

async function script(entry) {
  const result = await esbuild.build({
    entryPoints: [file(entry)],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    write: false,
    legalComments: "none",
    logLevel: "warning",
  });
  // The script sits inside a <script> element: a closing tag inside a string must not end it.
  return result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
}

function page(title, css, js, head = "") {
  return read("view/template.html")
    .replace("%TITLE%", () => title)
    .replace("%HEAD%", () => head)
    .replace("%CSS%", () => css)
    .replace("%JS%", () => js);
}

// The preview is also shown as a page of its own: it says in one line what it is.
const previewHead =
  '\n<meta name="claude:search" content="A clickable preview of the UX debt tool, a research preview that follows a process model for UX debt. You capture what you noticed in a product, sort it on a card, name three things, find who decides, pick one of four options and keep a history. The page shows a card and an inventory with four columns in a plain black and white look, with an invented shop as example. There is no assistant and nothing is stored.">';

const css = read("view/view.css");
out("dist/view.html", page("UX debt tool", css, await script("view/main-mcp.js")));
out("dist/preview.html", page("UX debt tool preview", css + "\n" + read("view/preview.css"), await script("view/main-preview.js"), previewHead).replace(/^<!doctype html>/i, "<!DOCTYPE html>"));

await esbuild.build({
  entryPoints: [file("src/main.js")],
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node18",
  outfile: file("bundle/server/index.js"),
  loader: { ".html": "text" },
  legalComments: "none",
  logLevel: "warning",
});
copyFileSync(new URL("manifest.json", import.meta.url), new URL("bundle/manifest.json", import.meta.url));
// The server file is CommonJS. Saying so inside the bundle keeps it that way wherever it is unpacked.
out("bundle/package.json", JSON.stringify({ name: "ux-debt-tool", version, private: true, type: "commonjs" }, null, 2) + "\n");
if (existsSync(new URL("icon.png", import.meta.url))) copyFileSync(new URL("icon.png", import.meta.url), new URL("bundle/icon.png", import.meta.url));

const kb = (p) => (readFileSync(new URL(p, import.meta.url)).length / 1024).toFixed(0) + " KB";
console.log(`view ${kb("dist/view.html")} · preview ${kb("dist/preview.html")} · server ${kb("bundle/server/index.js")}`);
