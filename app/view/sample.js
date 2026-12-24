// UX debt tool · example data for the preview.
// Invented shop "Hollowbrook Seeds" from the playbook example. Built with the same actions as the tool,
// so the example can only show states the rules allow.

import { newInventory } from "../src/rules.js";
import { run } from "../src/actions.js";

export function emptyState(model, nowIso) {
  return newInventory(model, nowIso);
}

export function sampleState(model) {
  let clock = Date.parse("2026-12-02T09:00:00Z");
  const tick = () => new Date((clock += 60000)).toISOString();
  const s = newInventory(model, tick());
  const chat = (name, args) => run("chat", name, s, model, args, tick());
  const click = (name, args) => run("click", name, s, model, args, tick());
  const mark = (statement, marking) => click("ui_set_marking", { statementId: statement.id, marking });

  chat("write_on_card", { entries: [{ card: "situation", field: "decides", said: "The founder. Rules about “how we sell” are the founder's call." }] });
  mark(s.situation.decides[0], "suspected");
  chat("write_on_card", { entries: [{ card: "situation", field: "reaches", said: "Through the roadmap owner, in planning." }] });

  // A debt item with one history line
  chat("capture_finding", { what: "The biggest drop in our checkout is at “Create account”.", where: "Checkout, step “Create account”", source: "Analytics" });
  mark(s.findings[0].what[0], "observed");
  click("ui_sort_finding", { findingId: "f1", outcome: "becomes a debt item" });
  chat("write_on_card", { entries: [{ card: "d1", field: "shouldBe", said: "First-time buyers can buy without an account. That is our roadmap goal “easy first purchase”." }] });
  chat("write_on_card", { entries: [{ card: "d1", field: "costUsers", said: "They get two extra screens and have to invent a password." }] });
  chat("write_on_card", { entries: [{ card: "d1", field: "costUsers", said: "I think some give up." }] });
  chat("write_on_card", { entries: [{ card: "d1", field: "cause", said: "The checkout requires an account." }] });
  const front = s.debtItems[0].front;
  mark(front.shouldBe[0], "observed");
  mark(front.costUsers[0], "observed");
  mark(front.costUsers[1], "suspected");
  mark(front.cause[0], "suspected");
  chat("write_on_card", { entries: [{ card: "d1", field: "shortName", said: "Account before first purchase" }] });
  chat("write_on_card", { entries: [{ card: "d1", field: "decidesFormally", said: "The roadmap owner." }] });
  chat("write_on_card", { entries: [{ card: "d1", field: "onBoard", said: "It will not happen without the founder." }] });
  click("ui_pick_option", { debtId: "d1", option: "make it decidable" });
  chat("write_on_card", { entries: [{ card: "d1", field: "reason", said: "Removing the account is the founder's call. January planning is the moment." }] });
  chat("set_look_again", { card: "d1", kind: "on date", detail: "2027-01-15" });

  // Still a finding: one of the three things is marked "to ask"
  clock = Date.parse("2026-12-09T09:00:00Z");
  chat("capture_finding", { what: "Support gets password questions right after first orders.", where: "Support inbox", source: "The support lead told me." });
  mark(s.findings[1].what[0], "suspected");
  click("ui_sort_finding", { findingId: "f2", outcome: "becomes a debt item" });
  chat("write_on_card", { entries: [{ card: "d2", field: "costUsers", said: "They wait for a reset mail before they can see their order." }] });
  chat("write_on_card", { entries: [{ card: "d2", field: "cause", said: "I would have to ask the developers.", marking: "to ask" }] });

  // A new finding, not sorted yet, with a suggested wording waiting
  clock = Date.parse("2026-12-16T09:00:00Z");
  chat("capture_finding", {
    what: "there's like a ton of throwaway addresses in the newsletter list",
    source: "Marketing told me.",
  });
  s.findings[2].what[0].suggestion = "Many throwaway addresses in the newsletter list.";
  return s;
}
