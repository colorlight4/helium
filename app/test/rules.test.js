import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../src/rules.js";
import { buildVm, resolveFocus, wireVm, wordsOf } from "../src/vm.js";
import { run } from "../src/actions.js";

const model = JSON.parse(readFileSync(new URL("../model/model.json", import.meta.url), "utf8"));
const T = "2026-12-24T10:00:00.000Z";
const fresh = () => R.newInventory(model, T);
const chat = (state, name, args) => run("chat", name, state, model, args, T);
const click = (state, name, args) => run("click", name, state, model, args, T);

function debtItem(state) {
  const f = R.captureFinding(state, model, { what: "Guests must create an account before paying" }, T);
  R.sortFinding(state, model, { findingId: f.id, outcome: "becomes a debt item" }, T);
  const d = R.findDebt(state, f.debtId);
  R.writeStatement(state, model, { target: d.id, field: "shouldBe", said: "Paying works without an account, says the brand promise" }, T);
  R.writeStatement(state, model, { target: d.id, field: "costUsers", said: "Some give up" }, T);
  R.writeStatement(state, model, { target: d.id, field: "cause", said: "The shop system wants an account" }, T);
  return d;
}

test("a new finding is a finding, not sorted, and nothing else", () => {
  const s = fresh();
  const f = R.captureFinding(s, model, { what: "  Guests must   create an account ", where: "Checkout" }, T);
  assert.equal(f.what[0].text, "Guests must create an account");
  assert.equal(f.what[0].marking, null);
  assert.equal(f.outcome, null);
  assert.equal(s.debtItems.length, 0);
  const vm = buildVm(s, model, { kind: "card", id: f.id }, T);
  assert.deepEqual(vm.columns.map((c) => c.ids.length), [1, 0, 0, 0]);
});

test("threshold: it stays a finding until three things are named", () => {
  const s = fresh();
  const f = R.captureFinding(s, model, { what: "x" }, T);
  R.sortFinding(s, model, { findingId: f.id, outcome: "becomes a debt item" }, T);
  const d = R.findDebt(s, f.debtId);
  assert.equal(R.debtStatus(model, d).key, "still a finding");
  assert.equal(R.threshold(d).missing.length, 3);
  R.writeStatement(s, model, { target: d.id, field: "shouldBe", said: "a" }, T);
  R.writeStatement(s, model, { target: d.id, field: "costUsers", said: "b" }, T);
  assert.equal(R.debtStatus(model, d).isDebt, false);
  assert.throws(() => R.pickOption(s, model, { debtId: d.id, option: "tackle it yourself" }, T), /still a finding/);
  // "to ask" means unknown: it does not count as named
  const c = R.writeStatement(s, model, { target: d.id, field: "cause", said: "have to ask the developer", marking: "to ask" }, T);
  assert.equal(R.debtStatus(model, d).isDebt, false);
  assert.deepEqual(R.threshold(d).missing, ["cause"]);
  const vm = buildVm(s, model, { kind: "card", id: d.id }, T);
  assert.equal(vm.columns[0].ids[0], d.id, "the card stays in the findings column");
  R.setMarking(s, model, { statementId: c.id, marking: "suspected" }, T);
  assert.equal(R.debtStatus(model, d).key, "no option yet");
  assert.equal(R.debtStatus(model, d).column, "open");
});

test("the person's words stay until they accept a suggestion", () => {
  const s = fresh();
  const d = debtItem(s);
  const st = R.writeStatement(s, model, { target: d.id, field: "costUsers", said: "people leave I think", suggestion: "People leave at this step." }, T);
  assert.equal(st.text, "people leave I think");
  assert.equal(st.by, "person");
  R.resolveSuggestion(s, { statementId: st.id, use: false }, T);
  assert.equal(st.text, "people leave I think");
  assert.equal(st.suggestion, null);
  const st2 = R.writeStatement(s, model, { target: d.id, field: "costUsers", said: "they call support", suggestion: "They call support." }, T);
  R.resolveSuggestion(s, { statementId: st2.id, use: true }, T);
  assert.equal(st2.text, "They call support.");
  assert.equal(st2.raw, "they call support");
  assert.equal(st2.by, "suggestion accepted");
});

test("history only grows; an unfinished pick can be changed", () => {
  const s = fresh();
  const d = debtItem(s);
  R.pickOption(s, model, { debtId: d.id, option: "tackle it yourself" }, T);
  assert.equal(d.history.length, 1);
  R.pickOption(s, model, { debtId: d.id, option: "defer deliberately" }, T);
  assert.equal(d.history.length, 1, "a line without a reason is replaced");
  assert.equal(d.history[0].option, "defer deliberately");
  assert.equal(R.debtStatus(model, d).column, "waiting");
  assert.equal(R.debtStatus(model, d).key, "parked");
  R.writeStatement(s, model, { target: d.id, field: "reason", said: "Relaunch in spring changes the checkout anyway" }, T);
  R.setLookAgain(s, model, { debtId: d.id, kind: "on trigger", detail: "relaunch date is announced, in the team meeting" }, T);
  R.pickOption(s, model, { debtId: d.id, option: "make it decidable" }, T);
  assert.equal(d.history.length, 2, "a line with a reason stays");
  assert.equal(d.history[0].option, "defer deliberately");
  assert.equal(R.debtStatus(model, d).column, "open");
  assert.throws(() => R.removeStatement(s, { statementId: d.history[0].reason[0].id }, T), /keeps its reason/);
});

test("look again needs a history line, and a trigger needs its event", () => {
  const s = fresh();
  const d = debtItem(s);
  assert.throws(() => R.setLookAgain(s, model, { debtId: d.id, kind: "next review" }, T), /no history line/);
  R.pickOption(s, model, { debtId: d.id, option: "defer deliberately" }, T);
  assert.throws(() => R.setLookAgain(s, model, { debtId: d.id, kind: "on trigger", detail: " " }, T), /trigger is needed/);
  assert.throws(() => R.setLookAgain(s, model, { debtId: d.id, kind: "soon" }, T), /Look again is one of/);
});

test("sorting: join needs a debt item; an empty card can be re-sorted, a written one cannot", () => {
  const s = fresh();
  const d = debtItem(s);
  const f2 = R.captureFinding(s, model, { what: "Password rules are shown only after an error" }, T);
  assert.throws(() => R.sortFinding(s, model, { findingId: f2.id, outcome: "joins an existing one" }, T), /Choose the debt item/);
  R.sortFinding(s, model, { findingId: f2.id, outcome: "joins an existing one", joinId: d.id }, T);
  let vm = buildVm(s, model, { kind: "card", id: f2.id }, T);
  assert.deepEqual(vm.focus, { kind: "card", id: d.id }, "a joined finding is shown on its debt item");
  assert.equal(vm.cards[d.id].evidence.length, 1);
  assert.equal(vm.columns[0].ids.includes(f2.id), false);

  const f3 = R.captureFinding(s, model, { what: "y" }, T);
  R.sortFinding(s, model, { findingId: f3.id, outcome: "becomes a debt item" }, T);
  const draftId = f3.debtId;
  assert.ok(buildVm(s, model, null, T).cards[draftId].sort, "an empty card still offers sorting");
  R.sortFinding(s, model, { findingId: f3.id, outcome: "discarded" }, T);
  assert.equal(R.findDebt(s, draftId), null);
  vm = buildVm(s, model, null, T);
  assert.deepEqual(vm.notKept, [f3.id]);

  const f4 = R.captureFinding(s, model, { what: "z" }, T);
  R.sortFinding(s, model, { findingId: f4.id, outcome: "becomes a debt item" }, T);
  R.writeStatement(s, model, { target: f4.debtId, field: "cause", said: "c" }, T);
  assert.throws(() => R.sortFinding(s, model, { findingId: f4.id, outcome: "stays a finding" }, T), /already has a card with content/);
  assert.equal(buildVm(s, model, null, T).cards[f4.debtId].sort, null);
  assert.throws(() => R.sortFinding(s, model, { findingId: f4.id, outcome: "nonsense" }, T), /not an outcome/);
});

test("writing: fields are routed, wrong places are refused", () => {
  const s = fresh();
  const f = R.captureFinding(s, model, { what: "x" }, T);
  assert.throws(() => R.writeStatement(s, model, { target: f.id, field: "cause", said: "c" }, T), /sorts the finding on the card first/);
  R.sortFinding(s, model, { findingId: f.id, outcome: "becomes a debt item" }, T);
  // the old finding id still works for the card's fields
  R.writeStatement(s, model, { target: f.id, field: "cause", said: "c" }, T);
  assert.equal(R.findDebt(s, f.debtId).front.cause.length, 1);
  // the card id works for the finding's fields; "what" is replaced, not added
  R.writeStatement(s, model, { target: f.debtId, field: "what", said: "x, corrected" }, T);
  assert.equal(f.what.length, 1);
  assert.equal(f.what[0].text, "x, corrected");
  assert.throws(() => R.writeStatement(s, model, { target: "d99", field: "cause", said: "c" }, T), /no card/);
  assert.throws(() => R.writeStatement(s, model, { target: f.debtId, field: "cause", said: "  " }, T), /empty/);
  assert.throws(() => R.writeStatement(s, model, { target: f.debtId, field: "cause", said: "c", marking: "sure" }, T), /markings are/);
  assert.throws(() => R.writeStatement(s, model, { target: f.debtId, field: "reason", said: "because" }, T), /no history line/);
  R.writeStatement(s, model, { target: "situation", field: "decides", said: "the product owner" }, T);
  assert.equal(s.situation.decides.length, 1);
  assert.equal(resolveFocus(s, { kind: "card", id: f.id }).id, f.debtId);
});

test("actions: the assistant's side cannot sort, mark by click or pick", async () => {
  const { CHAT, CLICK } = await import("../src/actions.js");
  for (const name of Object.keys(CLICK)) assert.equal(name in CHAT, false, name);
  assert.deepEqual(Object.keys(CHAT).sort(), ["capture_finding", "open_inventory", "set_look_again", "show_card", "take_back", "write_on_card"]);
  const s = fresh();
  assert.throws(() => chat(s, "ui_pick_option", {}), /Unknown action/);
});

test("actions: a whole pass, with the tool's wording in the guidance", () => {
  const s = fresh();
  let r = chat(s, "open_inventory", {});
  assert.match(r.text, /The inventory is empty/);
  r = chat(s, "capture_finding", { what: "Guests must create an account before paying" });
  assert.match(r.text, /Where in the product\?/);
  r = chat(s, "write_on_card", { entries: [{ card: "f1", field: "where", said: "Checkout, step 2" }] });
  assert.match(r.text, /How do you know\?/);
  r = chat(s, "write_on_card", { entries: [{ card: "f1", field: "source", said: "Three usability sessions in October" }] });
  assert.match(r.text, /Do not suggest an outcome/);
  r = click(s, "ui_set_marking", { statementId: s.findings[0].what[0].id, marking: "observed" });
  assert.match(r.text, /the person marked/);
  r = click(s, "ui_sort_finding", { findingId: "f1", outcome: "becomes a debt item" });
  assert.deepEqual(r.vm.focus, { kind: "card", id: "d1" });
  assert.match(r.text, /What should it be like, and who says so\?/);
  r = chat(s, "write_on_card", { entries: [{ card: "d1", field: "shouldBe", said: "Paying works without an account" }] });
  assert.match(r.text, /What does it cost users\?/);
  r = chat(s, "write_on_card", { entries: [{ card: "d1", field: "costUsers", said: "Some give up" }] });
  assert.match(r.text, /What probably causes it\?/);
  r = chat(s, "write_on_card", { entries: [{ card: "d1", field: "cause", said: "I would have to ask the developer", marking: "to ask" }] });
  assert.match(r.text, /If one is missing, it stays a finding\. That is a valid result\./);
  assert.equal(r.vm.cards.d1.isDebt, false);
  r = chat(s, "write_on_card", { entries: [{ card: "d1", field: "cause", said: "The shop system wants an account", replaces: s.debtItems[0].front.cause[0].id }] });
  assert.equal(r.vm.cards.d1.isDebt, true);
  assert.match(r.text, /Who actually decides\?/, "the situation comes before the switch");
  chat(s, "write_on_card", { entries: [{ card: "situation", field: "decides", said: "the product owner" }] });
  r = chat(s, "write_on_card", { entries: [{ card: "situation", field: "reaches", said: "through the weekly planning" }] });
  r = chat(s, "show_card", { card: "d1" });
  assert.match(r.text, /Who decides formally\?/);
  chat(s, "write_on_card", { entries: [{ card: "d1", field: "decidesFormally", said: "the product owner" }] });
  r = chat(s, "write_on_card", { entries: [{ card: "d1", field: "onBoard", said: "the lead developer" }] });
  assert.match(r.text, /Four ways to act\. Pick one, and say why\./);
  assert.match(r.text, /Do not point at one/);
  r = click(s, "ui_pick_option", { debtId: "d1", option: "make it decidable" });
  assert.match(r.text, /Why this option\?/);
  r = chat(s, "write_on_card", { entries: [{ card: "d1", field: "reason", said: "It is not mine to decide" }] });
  r = chat(s, "set_look_again", { card: "d1", kind: "on date", detail: "2027-01-15" });
  assert.equal(r.vm.cards.d1.history[0].lookAgain.kind, "on date");
  assert.equal(r.vm.cards.d1.status.column, "open");
  assert.equal(r.vm.cards.d1.status.key, "make it decidable");
  assert.ok(s.log.length >= 14);
  assert.ok(s.log.every((e) => e.actor === R.ACTOR_CHAT || e.actor === R.ACTOR_CLICK));
  const clicks = s.log.filter((e) => e.actor === R.ACTOR_CLICK).map((e) => e.action);
  assert.deepEqual(clicks, ["marking set", "finding sorted", "option picked"]);
});

test("after a click the view stays where the person is, or follows the card", () => {
  const s = fresh();
  chat(s, "write_on_card", { entries: [{ card: "situation", field: "decides", said: "the founder" }] });
  chat(s, "capture_finding", { what: "x" });
  // marking the situation while looking at the inventory keeps the inventory
  let r = click(s, "ui_set_marking", { focus: { kind: "inventory" }, statementId: s.situation.decides[0].id, marking: "suspected" });
  assert.deepEqual(r.vm.focus, { kind: "inventory" });
  // sorting on the finding card moves to the new card
  r = click(s, "ui_sort_finding", { focus: { kind: "card", id: "f1" }, findingId: "f1", outcome: "becomes a debt item" });
  assert.deepEqual(r.vm.focus, { kind: "card", id: "d1" });
  // sorting the empty card differently removes it: the view goes back to the finding
  r = click(s, "ui_sort_finding", { focus: { kind: "card", id: "d1" }, findingId: "f1", outcome: "stays a finding" });
  assert.deepEqual(r.vm.focus, { kind: "card", id: "f1" });
  assert.equal(r.vm.cards.f1.outcome, "stays a finding");
  assert.equal(r.vm.cards.d1, undefined);
});

test("several things said at once go in with one call, or none of them", () => {
  const s = fresh();
  chat(s, "capture_finding", { what: "The order mail does not say when the seeds arrive" });
  click(s, "ui_sort_finding", { findingId: "f1", outcome: "becomes a debt item" });
  const r = chat(s, "write_on_card", {
    entries: [
      { card: "d1", field: "shouldBe", said: "The mail names a delivery week" },
      { card: "d1", field: "costUsers", said: "They write to support to ask" },
      { card: "situation", field: "decides", said: "the founder" },
    ],
  });
  assert.equal(s.debtItems[0].front.shouldBe.length, 1);
  assert.equal(s.debtItems[0].front.costUsers.length, 1);
  assert.equal(s.situation.decides.length, 1);
  assert.deepEqual(r.vm.focus, { kind: "card", id: "d1" }, "the card that was worked on is shown, not the situation");
  assert.match(r.text, /What probably causes it\?/);
  // the second entry is refused: the first one is not written either
  const before = JSON.stringify(s);
  assert.throws(
    () => chat(s, "write_on_card", { entries: [{ card: "d1", field: "cause", said: "The template is old" }, { card: "d9", field: "cause", said: "x" }] }),
    /Entry 2 .*Nothing of this call was written\./,
  );
  assert.equal(JSON.stringify(s), before);
  assert.throws(() => chat(s, "write_on_card", { entries: [] }), /no entries/);
});

test("what travels to the card: the card in focus in full, the others as tiles, no words", () => {
  const s = fresh();
  for (let i = 0; i < 40; i++) {
    chat(s, "capture_finding", { what: `Finding number ${i} with a sentence of ordinary length about the checkout`, where: "Checkout", source: "own test" });
    click(s, "ui_sort_finding", { findingId: `f${i + 1}`, outcome: "becomes a debt item" });
    chat(s, "write_on_card", {
      entries: [
        { card: `d${i + 1}`, field: "shouldBe", said: "It should work the way the help page says it does" },
        { card: `d${i + 1}`, field: "costUsers", said: "People ask support and some give up" },
        { card: `d${i + 1}`, field: "cause", said: "The template was never updated after the change" },
      ],
    });
  }
  const one = chat(s, "show_card", { card: "d7" });
  const wire = wireVm(one.vm);
  assert.equal(wire.words, undefined);
  assert.equal(wire.cards.d7.full, true);
  assert.equal(wire.cards.d7.fields.length, 3);
  assert.equal(wire.cards.d7.fields[0].statements.length, 1);
  assert.equal(wire.cards.d8.full, undefined);
  assert.equal(wire.cards.d8.fields, undefined);
  assert.deepEqual(Object.keys(wire.cards.d8).sort(), ["date", "id", "isDebt", "kept", "outcome", "status", "title", "type"]);
  assert.equal(wire.columns.length, 4, "the inventory travels as lists of ids");
  const bytes = JSON.stringify(wire).length;
  assert.ok(bytes < 40000, `80 cards travel in ${bytes} bytes`);
  // the words the card has built in are the model's own
  assert.equal(wordsOf(model).kernel, model.kernel);
  assert.equal(wordsOf(model).options.title, model.options.title);
});
