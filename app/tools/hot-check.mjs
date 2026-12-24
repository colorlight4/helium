// One check of the preview page: what was typed survives a reload when the page that shows it keeps a snapshot.
import { launchChrome } from "./chrome.mjs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const url = pathToFileURL(path.resolve("dist/preview.html")).href;
const browser = await launchChrome();
const errors = [];
async function open(kept) {
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 1100, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.evaluateOnNewDocument((data) => {
    window.claude = { hot: { snapshot(fn) { window.__snap = fn; }, ready(cb) { queueMicrotask(() => cb(data || {})); } } };
  }, kept);
  await page.goto(url);
  await page.waitForSelector(".pv-chat");
  return page;
}
let page = await open(null);
await page.click(".pv-bar button:nth-of-type(2)"); // Start empty
await page.type(".pv-chat input[type=text]", "The filter resets when I go back from a product");
await page.click(".pv-chat button[type=submit]");
await page.waitForFunction(() => document.querySelector("[data-card]")?.textContent.includes("The filter resets"));
const kept = await page.evaluate(() => JSON.parse(JSON.stringify(window.__snap())));
console.log("snapshot:", Object.keys(kept).join(", "), "· findings", kept.inventory.findings.length, "· focus", JSON.stringify(kept.focus));
await page.close();
page = await open({ ...kept, theme: "dark" });
await page.waitForFunction(() => document.querySelector("[data-card]")?.textContent.includes("The filter resets"));
console.log("after reload: card", await page.$eval("[data-card]", (n) => n.getAttribute("data-card")), "· theme", await page.evaluate(() => document.documentElement.dataset.theme), "· asks:", await page.$eval(".pv-chat .ask", (n) => n.textContent));
await page.screenshot({ path: "shots/21_after_reload_dark.png" });
await page.close();
page = await open({ inventory: { schemaVersion: 99 } });
console.log("unusable snapshot falls back to the example:", await page.$eval("[data-card]", (n) => n.getAttribute("data-card")));
await browser.close();
console.log(errors.length ? errors.join("\n") : "no page errors");
