// The real card (dist/view.html, as packed into the server) inside a test host that follows the
// MCP Apps standard, wired to the real built server over stdio. A browser presses the buttons.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { launchChrome } from "../tools/chrome.mjs";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const dir = mkdtempSync(path.join(tmpdir(), "uxdebt-view-"));
const shots = path.resolve("shots/host");
mkdirSync(shots, { recursive: true });
let client, browser, page;
const errors = [];
/** Only for letting the browser paint before a picture. No check may depend on it. */
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** The longest a check waits for something to show. It goes on as soon as it is there. */
const TIMEOUT = 10_000;
/** Milliseconds by which every answer to a click is held back, to repeat the case of a slow computer. */
const SLOW = Number(process.env.SLOW_CARD_MS || 0);

before(async () => {
  await esbuild.build({ entryPoints: ["test/host/host.js"], bundle: true, format: "iife", outfile: "test/host/host.bundle.js", logLevel: "warning" });
  client = new Client({ name: "test-host", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve("bundle/server/index.js")], env: { ...process.env, UXDEBT_DATA_DIR: dir }, stderr: "pipe" }));
  browser = await launchChrome(["--hide-scrollbars"]);
  page = await browser.newPage();
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
  await page.setViewport({ width: 800, height: 900, deviceScaleFactor: 2 });
  await page.exposeFunction("__mcp", async (method, params) => {
    if (method === "tools/list") return client.listTools();
    if (method === "tools/call") {
      const answer = await client.callTool(params);
      if (SLOW && params.name.startsWith("ui_")) await pause(SLOW);
      return answer;
    }
    if (method === "resources/read") return client.readResource(params);
    throw new Error("unexpected " + method);
  });
  await page.goto(pathToFileURL(path.resolve("test/host/host.html")).href);
});
after(async () => {
  const chrome = browser?.process();
  await browser?.close();
  // After a longer run these two can stay open although the browser is gone, and the test would not end.
  chrome?.stdout?.destroy();
  chrome?.stderr?.destroy();
  await client?.close();
});

const assistant = (name, args) => page.evaluate((n, a) => window.host.assistantCalls(n, a), name, args);
/** Repeats an assertion until it holds. When the time is up, its last error is the result. */
async function eventually(check) {
  const end = Date.now() + TIMEOUT;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > end) {
        error.message = `still not so after ${TIMEOUT} ms: ${error.message}`;
        throw error;
      }
      await pause(25);
    }
  }
}
/** Waits until the card has taken every answer it asked for, so that it does not redraw under the mouse. */
const settled = (frame) =>
  frame.evaluate(
    (ms) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`the card still waits for an answer after ${ms} ms`)), ms);
        addEventListener("message", function done(e) {
          if (e.data !== "test: all answered") return;
          removeEventListener("message", done);
          clearTimeout(timer);
          resolve();
        });
        parent.postMessage("test: all answered?", "*");
      }),
    TIMEOUT,
  );
/** The frame of the newest card (or of card number n). */
async function card(n = -1) {
  const frames = await page.$$("iframe.card");
  const handle = frames.at(n);
  const frame = await handle.contentFrame();
  await frame.waitForSelector(".app .card, .app .board", { timeout: TIMEOUT });
  await settled(frame); // a new card reads the current state once more by itself
  return frame;
}
/** A press that the card handles alone, without the tool's server. */
const pressLocal = async (frame, selector) => {
  await eventually(() => frame.hover(selector));
  await settled(frame); // the touch can make the card read the current state
  // A new card's frame grows a moment after the card is drawn, which can push the button out of the window.
  // So scroll to it each time, and press once it stands still.
  let last;
  const point = await eventually(async () => {
    const before = last;
    const button = await frame.$(selector);
    await button.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    last = await button.clickablePoint();
    assert.deepEqual(last, before, `${selector} stands still`);
    return last;
  });
  await page.mouse.click(point.x, point.y);
};
/** A press that goes to the tool's server. The card tells the assistant about each answer it has taken, and draws in the same step. */
const press = async (frame, selector) => {
  const told = () => page.evaluate(() => window.host.contexts.length);
  const before = await told();
  await pressLocal(frame, selector);
  await eventually(async () => assert.ok((await told()) > before, `no answer to the press on ${selector}`));
};
/** A picture of the newest card (frames far outside the window are not painted, so scroll to it first). */
const shot = async (name, wholeWindow = false) => {
  await pause(150);
  const file = path.join(shots, name + ".png");
  if (wholeWindow) return page.screenshot({ path: file });
  const frame = (await page.$$("iframe.card")).at(-1);
  await frame.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await pause(250);
  await frame.screenshot({ path: file });
};
const file = () => JSON.parse(readFileSync(path.join(dir, "inventory.json"), "utf8"));
const lastContext = () => page.evaluate(() => window.host.contexts.at(-1)?.content?.[0]?.text || "");

test("the card connects, draws the result and takes the host's look", async () => {
  const r = await assistant("open_inventory", {});
  assert.equal(r.isError, false);
  const f = await card();
  assert.match(await f.$eval(".app", (e) => e.textContent), /Nothing here yet\. Say it in the chat\./);
  assert.match(await f.$eval('[data-block="privacy"]', (e) => e.textContent), /Describe people by role, not by name/);
  const look = await f.evaluate(() => ({ font: getComputedStyle(document.body).fontFamily, bg: getComputedStyle(document.querySelector(".card")).backgroundColor, mode: document.querySelector(".app").dataset.mode }));
  assert.match(look.font, /Georgia/, "host font is used");
  assert.equal(look.bg, "rgb(255, 253, 248)", "host colour is used");
  assert.equal(look.mode, "inline");
  await eventually(async () => {
    const height = await page.$eval("iframe.card", (e) => e.getBoundingClientRect().height);
    assert.ok(height > 120, "the frame grew to the card's height: " + height);
  });
  await shot("01_empty");
});

test("the person marks and sorts on the card; the assistant only wrote", async () => {
  await assistant("capture_finding", { what: "The order mail does not say when the seeds arrive", where: "Order confirmation mail", source: "I ordered myself last week" });
  const f = await card();
  assert.equal(await f.$eval('[data-field="what"] .st-text', (e) => e.textContent), "The order mail does not say when the seeds arrive");
  assert.equal(file().findings[0].outcome, null);
  await shot("02_finding");
  await press(f, '[data-act="mark"][data-m="observed"]');
  assert.equal(file().findings[0].what[0].marking, "observed");
  assert.equal(await f.$eval('[data-act="mark"][data-m="observed"]', (e) => e.getAttribute("aria-pressed")), "true");
  await press(f, '[data-act="sort"][data-outcome="becomes a debt item"]');
  assert.equal(file().findings[0].outcome, "becomes a debt item");
  assert.equal(await f.$eval(".app", (e) => e.dataset.focus), "d1", "the same card now shows the new card");
  assert.match(await lastContext(), /the person sorted finding f1: becomes a debt item/);
  assert.match(await lastContext(), /Next question, in the tool's wording, one question only: "What should it be like, and who says so\?"/);
  await shot("03_sorted");
  // an empty card can still be sorted differently, then back
  await press(f, '[data-act="sort"][data-outcome="stays a finding"]');
  assert.equal(file().debtItems.length, 0);
  await press(f, '[data-act="sort"][data-outcome="becomes a debt item"]');
  assert.equal(file().debtItems.length, 1);
});

test("three things, a suggestion, and the threshold", async () => {
  const id = file().debtItems[0].id;
  await assistant("write_on_card", { entries: [{ card: id, field: "shouldBe", said: "the mail should say like which week the seeds come, the shop promises that", suggestion: "The mail names the delivery week. The shop promises that." }] });
  let f = await card();
  assert.match(await f.$eval(".sugg", (e) => e.textContent), /Suggested wording/);
  assert.equal(file().debtItems[0].front.shouldBe[0].text, "the mail should say like which week the seeds come, the shop promises that", "their words stay");
  await shot("04_suggestion");
  await press(f, '[data-act="keep"]');
  assert.equal(file().debtItems[0].front.shouldBe[0].suggestion, null);
  assert.equal(file().debtItems[0].front.shouldBe[0].by, "person");
  await assistant("write_on_card", { entries: [{ card: id, field: "costUsers", said: "They write to support to ask" }] });
  await assistant("write_on_card", { entries: [{ card: id, field: "cause", said: "I have to ask the developer", marking: "to ask" }] });
  f = await card();
  assert.match(await f.$eval(".card .voice", (e) => e.textContent), /If one is missing, it stays a finding\. That is a valid result\./);
  assert.equal(await f.$eval(".card", (e) => e.classList.contains("is-debt")), false);
  assert.equal(await f.$('[data-block="options"]'), null, "no options while it is a finding");
  await shot("05_stays_finding");
  await press(f, '[data-field="cause"] [data-act="mark"][data-m="suspected"]');
  assert.equal(await f.$eval(".card", (e) => e.classList.contains("is-debt")), true, "now it is a debt item");
  await shot("06_debt_item");
});

test("an earlier card in the chat shows the current state when touched", async () => {
  const first = await card(1); // the finding card from the second tool call
  // A card reads the state at most every two seconds, so a touch right after the last one may do nothing: touch again.
  await eventually(async () => {
    await page.mouse.move(0, 0);
    await first.hover(".app");
    assert.equal(await first.$eval(".card", (e) => e.classList.contains("is-debt")), true);
  });
});

test("switch, options by click only, history", async () => {
  const id = file().debtItems[0].id;
  await assistant("write_on_card", { entries: [{ card: "situation", field: "decides", said: "the founder" }] });
  await assistant("write_on_card", { entries: [{ card: "situation", field: "reaches", said: "through the roadmap owner" }] });
  await assistant("write_on_card", { entries: [{ card: id, field: "decidesFormally", said: "the roadmap owner" }] });
  await assistant("write_on_card", { entries: [{ card: id, field: "onBoard", said: "the developer of the mail templates" }] });
  // the assistant tries what it must not be able to do
  const tried = await page.evaluate(() => window.host.assistantCalls("ui_pick_option", { debtId: "d2", option: "tackle it yourself" }).then(() => "called", (e) => e.message));
  assert.match(tried, /not visible to the assistant/);
  assert.equal(file().debtItems[0].history.length, 0);

  const f = await card();
  assert.equal(await f.$eval('[data-act="pick"]', (e) => e.disabled), true, "nothing can be picked before choosing");
  await shot("07_options");
  await pressLocal(f, '[data-act="select"][data-option="make it decidable"]');
  await press(f, '[data-act="pick"]');
  const line = file().debtItems[0].history[0];
  assert.equal(line.option, "make it decidable");
  assert.equal(line.by, "person, by click");
  assert.match(await lastContext(), /"Why this option\?"/);
  assert.match(await f.$eval(".hline", (e) => e.textContent), /reason open/);
  await shot("08_picked");
  await assistant("write_on_card", { entries: [{ card: id, field: "reason", said: "It is not mine to decide, the roadmap owner sets the texts" }] });
  await assistant("set_look_again", { card: id, kind: "on date", detail: "2027-01-15" });
  const g = await card();
  assert.match(await g.$eval(".hline", (e) => e.textContent), /make it decidable.*Look again: on date, 2027-01-15.*It is not mine to decide/s);
  assert.equal(file().debtItems[0].history.length, 1);
  await shot("09_history");
});

test("inventory in fullscreen, dark look, and back", async () => {
  await assistant("capture_finding", { what: "Password rules show only after an error" });
  const f = await card();
  await press(f, '[data-act="open-inventory"]');
  await page.setViewport({ width: 1360, height: 860, deviceScaleFactor: 1.5 });
  await eventually(async () => assert.equal(await f.evaluate(() => innerWidth), 1360, "the card fills the window"));
  assert.equal(await f.$eval(".app", (e) => e.dataset.mode), "fullscreen");
  const columns = await f.$$eval(".col", (cols) => cols.map((c) => [c.dataset.col, c.querySelectorAll(".tile").length]));
  assert.deepEqual(columns, [["findings", 1], ["open", 1], ["waiting", 0], ["closed", 0]]);
  assert.equal(await f.$eval('.col[data-col="open"] .tile', (e) => e.classList.contains("is-debt")), true);
  await shot("10_inventory_full", true);
  await page.evaluate(() => window.host.setTheme("dark"));
  await eventually(async () => assert.equal(await f.evaluate(() => getComputedStyle(document.querySelector(".tile")).backgroundColor), "rgb(34, 32, 30)"));
  await shot("11_inventory_full_dark", true);
  await press(f, '.col[data-col="open"] .tile');
  assert.equal(await f.$eval(".app", (e) => e.dataset.focus), file().debtItems[0].id);
  assert.match(await lastContext(), /the person is looking at this now/);
  await shot("12_card_full_dark", true);
  await pressLocal(f, '[data-act="close"]');
  await eventually(async () => assert.equal(await f.$eval(".app", (e) => e.dataset.mode), "inline"));
  await page.evaluate(() => window.host.setTheme("light"));
});

test("the card only used tools that are its own, and nothing broke", async () => {
  const calls = await page.evaluate(() => window.host.calls);
  assert.ok(calls.length >= 8);
  assert.ok(calls.every((c) => c.allowed && c.name.startsWith("ui_")), JSON.stringify(calls));
  assert.deepEqual(errors, []);
  const log = file().log;
  const byClick = log.filter((e) => e.actor === "person, by click").map((e) => e.action);
  assert.deepEqual(byClick, ["marking set", "finding sorted", "finding sorted", "finding sorted", "own words kept", "marking set", "option picked"]);
});
