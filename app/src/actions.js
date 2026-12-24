// UX debt tool · what the two sides may do.
// CHAT: what the assistant can do, from the person's words. It writes. It never decides.
// CLICK: what only the person can do, with a button on the card. These are hidden from the assistant.
// Shared by the server (MCP tools) and the standalone preview.

import * as R from "./rules.js";
import { buildVm, describeFocus, nextStep, resolveFocus } from "./vm.js";

export const LABEL_FIELDS = ["shortName", "product"];
export const WRITE_FIELDS = [
  "decides",
  "reaches",
  "what",
  "where",
  "source",
  "shouldBe",
  "costUsers",
  "cause",
  "decidesFormally",
  "onBoard",
  "reason",
  ...LABEL_FIELDS,
];

function cardFocus(id) {
  return id === "situation" ? { kind: "situation" } : { kind: "card", id };
}

/** Actions of the assistant. Each returns what happened and where to look. */
export const CHAT = {
  open_inventory(state, model, args) {
    return { focus: { kind: "inventory" }, happened: "The inventory is shown to the person.", changed: false };
  },

  show_card(state, model, { card }) {
    if (card === "situation") return { focus: { kind: "situation" }, happened: "The situation is shown to the person.", changed: false };
    if (!R.findFinding(state, card) && !R.findDebt(state, card)) throw new R.RuleError(`There is no card "${card}" in this inventory.`, "target");
    return { focus: cardFocus(card), happened: `Card ${card} is shown to the person.`, changed: false };
  },

  capture_finding(state, model, args, nowIso) {
    const finding = R.captureFinding(state, model, args, nowIso);
    return { focus: cardFocus(finding.id), happened: `Written as a new finding, card ${finding.id}, in the person's words.`, changed: true };
  },

  /** One or several things the person said in one go, each to its card and field. All or nothing. */
  write_on_card(state, model, { entries }, nowIso) {
    if (!Array.isArray(entries) || !entries.length) throw new R.RuleError("Nothing to write: no entries.", "empty");
    const happened = [];
    let focus = null;
    entries.forEach((entry, index) => {
      const { card, field, said } = entry;
      const where = card === "situation" ? "the situation" : `card ${card}`;
      try {
        if (LABEL_FIELDS.includes(field)) {
          R.setLabel(state, { target: card, field, value: said }, nowIso);
          happened.push(`${where}: ${field} set to "${said}".`);
        } else {
          const statement = R.writeStatement(
            state,
            model,
            { target: card, field, said, suggestion: entry.suggestion, marking: entry.marking, replaces: entry.replaces },
            nowIso,
          );
          happened.push(
            `Written on ${where}, field ${field}, in the person's words (${statement.id}).` +
              (statement.suggestion ? ' Your suggested wording is shown next to it. The card keeps the person\'s words until they press "Use this" or "Keep mine".' : ""),
          );
        }
      } catch (error) {
        if (error instanceof R.RuleError && entries.length > 1) {
          throw new R.RuleError(`Entry ${index + 1} (${field} on ${where}): ${error.message} Nothing of this call was written.`, error.code);
        }
        throw error;
      }
      // Show the card that was worked on; the situation only if nothing else was written.
      if (card !== "situation" || !focus) focus = cardFocus(card);
    });
    return { focus, happened: happened.join("\n"), changed: true };
  },

  take_back(state, model, { statement }, nowIso) {
    const found = R.removeStatement(state, { statementId: statement }, nowIso);
    return { focus: cardFocus(found.target), happened: `Taken back: ${statement} (${found.field}).`, changed: true };
  },

  set_look_again(state, model, { card, kind, detail }, nowIso) {
    const line = R.setLookAgain(state, model, { debtId: card, kind, detail }, nowIso);
    return {
      focus: cardFocus(card),
      happened: `Card ${card}: look again ${line.lookAgain.kind}${line.lookAgain.detail ? ", " + line.lookAgain.detail : ""}.`,
      changed: true,
    };
  },
};

/** Actions of the person, by click. */
export const CLICK = {
  ui_get_state(state, model, { focus }) {
    return { focus: focus || { kind: "inventory" }, happened: null, changed: false };
  },

  ui_sort_finding(state, model, { findingId, outcome, joinId }, nowIso) {
    const finding = R.sortFinding(state, model, { findingId, outcome, joinId }, nowIso);
    const target = finding.debtId || finding.joins || finding.id;
    return {
      focus: cardFocus(target),
      happened: `sorted finding ${finding.id}: ${outcome}${finding.debtId ? ` (card ${finding.debtId})` : ""}${finding.joins ? ` (${finding.joins})` : ""}.`,
      changed: true,
    };
  },

  ui_set_marking(state, model, { statementId, marking }, nowIso) {
    const found = R.setMarking(state, model, { statementId, marking }, nowIso);
    return { focus: cardFocus(found.target), happened: `marked ${statementId} ("${found.statement.text}") as ${marking}.`, changed: true };
  },

  ui_resolve_suggestion(state, model, { statementId, use }, nowIso) {
    const found = R.resolveSuggestion(state, { statementId, use }, nowIso);
    return {
      focus: cardFocus(found.target),
      happened: use ? `accepted the suggested wording for ${statementId}.` : `kept their own words for ${statementId}.`,
      changed: true,
    };
  },

  ui_pick_option(state, model, { debtId, option }, nowIso) {
    R.pickOption(state, model, { debtId, option }, nowIso);
    return { focus: cardFocus(debtId), happened: `picked the option "${option}" for card ${debtId}.`, changed: true };
  },
};

const KEEP_SHORT = "The card is shown to the person in the chat. Do not repeat what is on it. Reply in one or two short sentences.";

/** Text result for the assistant after one of its own actions. */
export function chatText(vm, happened, extra = []) {
  return [happened, "", describeFocus(vm), "", nextStep(vm, vm.focus), ...extra, "", KEEP_SHORT].join("\n");
}

/** Text the view hands to the assistant after the person pressed a button. */
export function clickText(vm, happened) {
  const head = happened ? `UX debt tool: on the card, the person ${happened}` : "UX debt tool: the person is looking at this now.";
  return [head, "", describeFocus(vm), "", nextStep(vm, vm.focus)].join("\n");
}

/**
 * Run one action on the stored state.
 * `side` is "chat" or "click". Returns { vm, text, changed }.
 */
export function run(side, name, state, model, args, nowIso, extra = {}) {
  const table = side === "click" ? CLICK : CHAT;
  const action = table[name];
  if (!action) throw new R.RuleError(`Unknown action "${name}".`, "action");
  // An action works on a copy and is taken over only as a whole: if a rule refuses it halfway,
  // nothing of it is in the inventory.
  const draft = structuredClone(state);
  const result = action(draft, model, args || {}, nowIso);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, draft);
  // After a click the view stays where the person is looking (a card, or the inventory),
  // unless that card is gone because of the click: then it follows the action.
  let focus = result.focus;
  if (side === "click" && args && args.focus) {
    const kept = resolveFocus(state, args.focus);
    if (kept.kind === args.focus.kind) focus = kept;
  }
  const vm = buildVm(state, model, focus, nowIso, extra);
  const text = side === "click" ? clickText(vm, result.happened) : chatText(vm, result.happened, extra.notes || []);
  return { vm, text, changed: result.changed };
}
