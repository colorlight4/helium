// The built server, as the chat app would start it: one process, spoken to over stdio.
// Checks what the assistant can see and do, what only the card can do, and what is on disk.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

// UXDEBT_SERVER lets the same checks run against an unpacked copy of the finished bundle.
const SERVER = path.resolve(process.env.UXDEBT_SERVER || "bundle/server/index.js");
const dir = mkdtempSync(path.join(tmpdir(), "uxdebt-"));
let client;

async function connect(dataDir = dir) {
  const c = new Client({ name: "test-host", version: "0" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env, UXDEBT_DATA_DIR: dataDir }, stderr: "pipe" }));
  return c;
}
const text = (r) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
const call = (name, args = {}, c = client) => c.callTool({ name, arguments: args });

before(async () => { client = await connect(); });
after(async () => { await client.close(); });

test("the server introduces itself and gives the assistant its rules", () => {
  assert.equal(client.getServerVersion().name, "ux-debt-tool");
  const instructions = client.getInstructions();
  assert.match(instructions, /You do not judge and you do not decide/);
  assert.match(instructions, /Never fill a gap/);
  assert.match(instructions, /Describe people by role, not by name/);
});

test("the assistant sees six tools; the five decisions are for the card only", async () => {
  const { tools } = await client.listTools();
  const visibleToModel = (t) => !t._meta?.ui?.visibility || t._meta.ui.visibility.includes("model");
  const forModel = tools.filter(visibleToModel).map((t) => t.name).sort();
  const forCard = tools.filter((t) => !visibleToModel(t)).map((t) => t.name).sort();
  assert.deepEqual(forModel, ["capture_finding", "open_inventory", "set_look_again", "show_card", "take_back", "write_on_card"]);
  assert.deepEqual(forCard, ["ui_get_state", "ui_pick_option", "ui_resolve_suggestion", "ui_set_marking", "ui_sort_finding"]);
  for (const t of tools) {
    assert.equal(t._meta.ui.resourceUri, "ui://ux-debt-tool/card.html", t.name);
    if (!visibleToModel(t)) assert.deepEqual(t._meta.ui.visibility, ["app"], t.name);
  }
  // nothing among the assistant's tools sorts, picks or closes
  for (const name of forModel) assert.doesNotMatch(name, /sort|pick|option|close|decide/);
  const write = tools.find((t) => t.name === "write_on_card");
  assert.deepEqual(write.inputSchema.required, ["entries"]);
  const entry = write.inputSchema.properties.entries.items;
  assert.deepEqual([...entry.required].sort(), ["card", "field", "said"]);
  assert.ok(entry.properties.field.enum.includes("cause"));
  assert.equal(entry.properties.field.enum.includes("option"), false);
  const open = tools.find((t) => t.name === "open_inventory");
  assert.deepEqual(open._meta.ui.entrypoints, [{ type: "global" }]);
});

test("the card is one self-contained page", async () => {
  const { resources } = await client.listResources();
  assert.equal(resources.length, 1);
  assert.equal(resources[0].uri, "ui://ux-debt-tool/card.html");
  const { contents } = await client.readResource({ uri: resources[0].uri });
  assert.equal(contents[0].mimeType, "text/html;profile=mcp-app");
  assert.deepEqual(contents[0]._meta.ui.availableDisplayModes, ["inline", "fullscreen"]);
  const html = contents[0].text;
  assert.ok(html.length > 100000);
  for (const loads of [/<script[^>]+\bsrc=/i, /<link\b/i, /@import/i, /url\(\s*["']?https?:/i, /<img[^>]+src=["']https?:/i]) {
    assert.ok(!loads.test(html), `nothing is loaded from outside (${loads})`);
  }
});

let key;
test("a whole pass: the assistant writes, the card decides, the file keeps it", async () => {
  let r = await call("open_inventory");
  assert.match(text(r), /The inventory is empty/);
  key = r.structuredContent.key;
  assert.ok(key && key.length >= 16);
  assert.equal(existsSync(path.join(dir, "inventory.json")), false, "looking changes nothing");

  r = await call("capture_finding", { what: "The order mail does not say when the seeds arrive", where: "Order confirmation mail" });
  assert.match(text(r), /How do you know\?/);
  assert.deepEqual(r.structuredContent.vm.focus, { kind: "card", id: "f1" });
  assert.ok(existsSync(path.join(dir, "inventory.json")));
  await call("write_on_card", { entries: [{ card: "f1", field: "source", said: "I ordered myself last week" }] });

  // the assistant cannot sort: no such tool, and the card's tool refuses without the card's key
  r = await call("ui_sort_finding", { clickKey: "guess", findingId: "f1", outcome: "becomes a debt item" });
  assert.equal(r.isError, true);
  assert.match(text(r), /only be done on the card, by the person's own click/);
  r = await call("write_on_card", { entries: [{ card: "f1", field: "cause", said: "x" }] });
  assert.equal(r.isError, true);
  assert.match(text(r), /the person sorts the finding on the card first/);

  // the person clicks
  r = await call("ui_sort_finding", { clickKey: key, focus: { kind: "card", id: "f1" }, findingId: "f1", outcome: "becomes a debt item" });
  assert.notEqual(r.isError, true, text(r));
  assert.deepEqual(r.structuredContent.vm.focus, { kind: "card", id: "d1" });
  assert.match(r.structuredContent.context, /the person sorted finding f1: becomes a debt item/);
  assert.match(r.structuredContent.context, /What should it be like, and who says so\?/);

  await call("write_on_card", { entries: [{ card: "d1", field: "shouldBe", said: "The mail names a delivery week", suggestion: "The mail names the delivery week." }] });
  await call("write_on_card", { entries: [{ card: "d1", field: "costUsers", said: "They write to support to ask" }] });
  r = await call("write_on_card", { entries: [{ card: "d1", field: "cause", said: "I have to ask the developer", marking: "to ask" }] });
  assert.equal(r.structuredContent.vm.cards.d1.isDebt, false);
  assert.match(text(r), /If one is missing, it stays a finding\. That is a valid result\./);
  // picking is refused while it is still a finding, even from the card
  r = await call("ui_pick_option", { clickKey: key, debtId: "d1", option: "tackle it yourself" });
  assert.equal(r.isError, true);
  assert.match(text(r), /still a finding/);

  const cause = r.structuredContent, causeId = (await call("show_card", { card: "d1" })).structuredContent.vm.cards.d1.fields[2].statements[0].id;
  r = await call("ui_set_marking", { clickKey: key, focus: { kind: "card", id: "d1" }, statementId: causeId, marking: "suspected" });
  assert.equal(r.structuredContent.vm.cards.d1.isDebt, true);
  const shouldId = r.structuredContent.vm.cards.d1.fields[0].statements[0].id;
  r = await call("ui_resolve_suggestion", { clickKey: key, focus: { kind: "card", id: "d1" }, statementId: shouldId, use: true });
  assert.equal(r.structuredContent.vm.cards.d1.fields[0].statements[0].text, "The mail names the delivery week.");
  assert.equal(r.structuredContent.vm.cards.d1.fields[0].statements[0].raw, "The mail names a delivery week");

  await call("write_on_card", { entries: [{ card: "situation", field: "decides", said: "the founder" }] });
  r = await call("write_on_card", { entries: [{ card: "situation", field: "reaches", said: "through the roadmap owner" }] });
  assert.match(text(r), /Card d1 is at the switch: go on there with show_card/);
  await call("write_on_card", { entries: [{ card: "d1", field: "decidesFormally", said: "the roadmap owner" }] });
  r = await call("write_on_card", { entries: [{ card: "d1", field: "onBoard", said: "the developer of the mail templates" }] });
  assert.match(text(r), /Do not point at one/);
  r = await call("set_look_again", { card: "d1", kind: "next review" });
  assert.equal(r.isError, true, "no history line before the person picked");
  r = await call("ui_pick_option", { clickKey: key, focus: { kind: "card", id: "d1" }, debtId: "d1", option: "tackle it yourself" });
  assert.match(r.structuredContent.context, /Why this option\?/);
  await call("write_on_card", { entries: [{ card: "d1", field: "reason", said: "A text change, and the developer agreed" }] });
  r = await call("set_look_again", { card: "d1", kind: "on trigger", detail: "the next order mail goes out, I am on copy" });
  const vm = r.structuredContent.vm;
  assert.equal(vm.cards.d1.status.key, "tackle it yourself");
  assert.equal(vm.cards.d1.history.length, 1);
  assert.equal(vm.columns.find((c) => c.id === "open").ids[0], "d1");

  const file = JSON.parse(readFileSync(path.join(dir, "inventory.json"), "utf8"));
  assert.equal(file.schemaVersion, 1);
  assert.equal(file.debtItems[0].history[0].by, "person, by click");
  const actors = new Set(file.log.map((e) => e.actor));
  assert.deepEqual([...actors].sort(), ["assistant, from the person's words in the chat", "person, by click"]);
  assert.deepEqual(file.log.filter((e) => e.actor === "person, by click").map((e) => e.action), ["finding sorted", "marking set", "suggestion accepted", "option picked"]);
  assert.ok(readdirSync(path.join(dir, "backups")).includes("inventory-previous.json"));
});

test("after a restart the inventory and the card's key are still there", async () => {
  const second = await connect();
  try {
    const r = await call("open_inventory", {}, second);
    assert.equal(r.structuredContent.key, key);
    assert.match(text(r), /d1 · The order mail does not say when the seeds arrive · tackle it yourself/);
    const again = await call("ui_get_state", { clickKey: key, focus: { kind: "card", id: "d1" } }, second);
    assert.equal(again.structuredContent.vm.cards.d1.history[0].lookAgain.kind, "on trigger");
  } finally {
    await second.close();
  }
});

test("a broken file is reported and never overwritten", async () => {
  const broken = mkdtempSync(path.join(tmpdir(), "uxdebt-broken-"));
  writeFileSync(path.join(broken, "inventory.json"), "{ this is not json");
  const c = await connect(broken);
  try {
    const r = await call("capture_finding", { what: "x" }, c);
    assert.equal(r.isError, true);
    assert.match(text(r), /cannot be read/);
    assert.equal(readFileSync(path.join(broken, "inventory.json"), "utf8"), "{ this is not json");
  } finally {
    await c.close();
  }
});

test("wrong input is refused with a reason the assistant can act on", async () => {
  let r = await call("write_on_card", { entries: [{ card: "d1", field: "option", said: "tackle it yourself" }] }).catch((e) => ({ isError: true, content: [{ type: "text", text: String(e.message) }] }));
  assert.equal(r.isError, true);
  r = await call("show_card", { card: "d77" });
  assert.equal(r.isError, true);
  assert.match(text(r), /no card "d77"/);
  r = await call("take_back", { statement: "s1" });
  assert.equal(r.isError, true);
  assert.match(text(r), /can be replaced, not removed/);
});
