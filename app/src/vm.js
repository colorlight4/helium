// UX debt tool · view model and guidance.
// Turns the stored inventory into (a) what the view draws and (b) the short text the assistant gets.
// Pure functions. Shared by the server and the standalone preview. The view itself holds no rules.

import { threshold, debtStatus, findFinding, findDebt, lastHistory, debtHasContent, TOOL_VERSION } from "./rules.js";

// Statements in these fields carry no marking chips in the view (tool decision for the preview).
const NOT_MARKABLE = new Set(["where", "source", "reason"]);
const KEPT_OUTCOMES = new Set([null, "stays a finding"]);

function viewStatement(s) {
  return { id: s.id, text: s.text, marking: s.marking, by: s.by, raw: s.raw, suggestion: s.suggestion };
}

function fieldsOf(defs, source) {
  return defs.map((def) => ({
    id: def.id,
    q: def.q,
    hint: def.hint || null,
    markable: !NOT_MARKABLE.has(def.id),
    statements: source[def.id].map(viewStatement),
    open: source[def.id].length === 0,
  }));
}

export function debtName(state, debt) {
  if (debt.shortName) return debt.shortName;
  const origin = findFinding(state, debt.fromFinding);
  return (origin && origin.what[0] && origin.what[0].text) || debt.id;
}

function joinTargets(state, exceptDebtId) {
  return state.debtItems
    .filter((d) => d.id !== exceptDebtId && !d.closure && threshold(d).passed)
    .map((d) => ({ id: d.id, name: debtName(state, d) }));
}

function sortBlock(state, model, finding, exceptDebtId) {
  return {
    findingId: finding.id,
    outcome: finding.outcome,
    main: model.sort.outcomes.filter((o) => o.kind === "main").map((o) => o.id),
    other: model.sort.outcomes.filter((o) => o.kind === "other").map((o) => o.id),
    joinTargets: joinTargets(state, exceptDebtId),
  };
}

export function findingCard(state, model, finding) {
  const joined = finding.joins ? findDebt(state, finding.joins) : null;
  return {
    id: finding.id,
    type: "finding",
    date: finding.date,
    title: finding.what[0] ? finding.what[0].text : "",
    fields: fieldsOf(model.findings.fields, finding),
    outcome: finding.outcome,
    kept: KEPT_OUTCOMES.has(finding.outcome),
    sortedOn: finding.sortedOn,
    joins: joined ? { id: joined.id, name: debtName(state, joined) } : null,
    sort: sortBlock(state, model, finding, null),
  };
}

export function debtCard(state, model, debt) {
  const origin = findFinding(state, debt.fromFinding);
  const status = debtStatus(model, debt);
  const questionOf = (id) => model.debtItem.fields.find((f) => f.id === id).q;
  const line = lastHistory(debt);
  const evidence = state.findings
    .filter((f) => f.joins === debt.id)
    .map((f) => ({
      findingId: f.id,
      date: f.date,
      text: f.what[0] ? f.what[0].text : "",
      marking: f.what[0] ? f.what[0].marking : null,
      source: f.source.map((s) => s.text).join(" · "),
    }));
  return {
    id: debt.id,
    type: "debt",
    isDebt: status.isDebt,
    date: debt.date,
    shortName: debt.shortName,
    product: debt.product,
    title: debtName(state, debt),
    finding: {
      id: origin ? origin.id : null,
      label: model.debtItem.findingLabel,
      fields: origin ? fieldsOf(model.findings.fields, origin) : [],
    },
    fields: fieldsOf(model.debtItem.fields, debt.front),
    named: model.debtItem.fields.length - status.missing.length,
    missing: status.missing.map(questionOf),
    // Sorting can be changed as long as nothing is written on the card.
    sort: origin && !debtHasContent(debt) ? sortBlock(state, model, origin, debt.id) : null,
    evidence,
    switch: { fields: fieldsOf(model.switch.fields, debt.switch) },
    options: {
      enabled: status.isDebt && !debt.closure,
      list: model.options.list,
      pending: line && line.reason.length === 0 ? line.option : null,
    },
    history: debt.history
      .map((h) => ({
        id: h.id,
        date: h.date,
        option: h.option,
        stage: h.stage,
        lookAgain: h.lookAgain,
        reason: h.reason.map(viewStatement),
        complete: h.reason.length > 0,
      }))
      .reverse(),
    status: { column: status.column, key: status.key, option: status.option || null },
  };
}

/** A finding that became a card, or joined one, is shown as that card. */
export function resolveFocus(state, focus) {
  if (!focus || !focus.kind) return { kind: "inventory" };
  if (focus.kind === "situation") return { kind: "situation" };
  if (focus.kind !== "card") return { kind: "inventory" };
  const finding = findFinding(state, focus.id);
  if (finding && finding.debtId) return { kind: "card", id: finding.debtId };
  if (finding && finding.joins && findDebt(state, finding.joins)) return { kind: "card", id: finding.joins };
  if (finding || findDebt(state, focus.id)) return { kind: "card", id: focus.id };
  return { kind: "inventory" };
}

function newestFirst(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const na = Number(a.id.slice(1));
  const nb = Number(b.id.slice(1));
  return nb - na;
}

/** The words of the model and the tool that the view shows. The card has them built in. */
export function wordsOf(model) {
  return {
    kernel: model.kernel,
    markings: model.markings,
    situation: { n: model.situation.n, title: model.situation.title, line: model.situation.line },
    findings: { n: model.findings.n, title: model.findings.title, line: model.findings.line },
    sort: { title: model.sort.title, line: model.sort.line },
    debtItem: { n: model.debtItem.n, title: model.debtItem.title, line: model.debtItem.line, missing: model.debtItem.missing },
    switch: { n: model.switch.n, title: model.switch.title, line: model.switch.line },
    options: { n: model.options.n, title: model.options.title, line: model.options.line, aid: model.options.aid },
    history: { n: model.history.n, title: model.history.title, line: model.history.line, note: model.history.note, lookAgainLabel: model.history.lookAgainLabel },
    inventory: { title: model.inventory.title },
    ui: model.ui,
  };
}

/**
 * What is sent to the card: the card in focus in full, every other card as a tile, no words.
 * Keeps a result small however large the inventory is.
 */
export function wireVm(vm) {
  const { words, cards, ...rest } = vm;
  const focusId = vm.focus.kind === "card" ? vm.focus.id : null;
  const light = {};
  for (const [id, card] of Object.entries(cards)) {
    light[id] =
      id === focusId
        ? { ...card, full: true }
        : { id, type: card.type, title: card.title, date: card.date, outcome: card.outcome ?? null, kept: card.kept ?? true, isDebt: card.isDebt ?? false, status: card.status ?? null };
  }
  return { ...rest, cards: light };
}

/** Everything the view needs, ready to draw. */
export function buildVm(state, model, focus, nowIso, extra = {}) {
  const cards = {};
  const columns = { findings: [], open: [], waiting: [], closed: [] };
  const notKept = [];
  for (const finding of state.findings) {
    if (finding.debtId) continue;
    const card = findingCard(state, model, finding);
    cards[finding.id] = card;
    if (finding.joins) continue; // shown on the debt item it joined
    if (card.kept) columns.findings.push(card);
    else notKept.push(card);
  }
  for (const debt of state.debtItems) {
    cards[debt.id] = debtCard(state, model, debt);
    columns[cards[debt.id].status.column].push(cards[debt.id]);
  }
  return {
    v: 1,
    modelVersion: state.modelVersion,
    toolVersion: TOOL_VERSION,
    today: nowIso.slice(0, 10),
    rev: state.log.length,
    focus: resolveFocus(state, focus),
    cards,
    columns: model.inventory.columns.map((col) => ({
      id: col.id,
      title: col.title,
      line: col.line,
      ids: columns[col.id].sort(newestFirst).map((c) => c.id),
    })),
    notKept: notKept.sort(newestFirst).map((c) => c.id),
    situation: { fields: fieldsOf(model.situation.fields, state.situation), updated: state.situation.updated },
    showPrivacy: state.findings.length <= 1 && state.debtItems.length === 0,
    dataFile: extra.dataFile || null,
    words: wordsOf(model),
  };
}

// ---------------------------------------------------------------- text for the assistant

function statementsText(statements, ui, markable = true) {
  if (!statements.length) return ui.open;
  return statements
    .map((s) => {
      const notes = [s.id, ...(markable || s.marking ? [s.marking || ui.notMarked] : [])];
      if (s.suggestion) notes.push("a suggested wording waits for the person's choice on the card");
      return `"${s.text}" (${notes.join(", ")})`;
    })
    .join(" · ");
}

function fieldLines(fields, ui, pad = "  ") {
  return fields.map((f) => `${pad}[${f.id}] ${f.q} ${statementsText(f.statements, ui, f.markable)}`);
}

export function describeSituation(vm) {
  return [`Situation (target "situation") · ${vm.words.situation.line}`, ...fieldLines(vm.situation.fields, vm.words.ui)].join("\n");
}

/** The card as plain text, so the assistant knows what is on it. */
export function describeCard(vm, card) {
  const ui = vm.words.ui;
  const lines = [];
  if (card.type === "finding") {
    const sorted = card.outcome ? `sorted by the person: ${card.outcome}` : ui.notSortedYet;
    lines.push(`Card ${card.id} · finding · ${sorted}`);
    lines.push(...fieldLines(card.fields, ui));
    return lines.join("\n");
  }
  const head = card.isDebt ? "debt item" : `${ui.stillAFinding} (${card.named} of 3 things named)`;
  lines.push(`Card ${card.id} · ${head}${card.shortName ? ` · "${card.shortName}"` : ""}${card.product ? ` · ${card.product}` : ""}`);
  lines.push(` ${card.finding.label}:`);
  lines.push(...fieldLines(card.finding.fields, ui));
  lines.push(" The three things:");
  lines.push(...fieldLines(card.fields, ui));
  if (card.evidence.length) {
    lines.push(` ${ui.evidence}: ${card.evidence.map((e) => `"${e.text}" (${e.findingId})`).join(" · ")}`);
  }
  if (card.isDebt) {
    lines.push(" Switch:");
    lines.push(...fieldLines(card.switch.fields, ui));
    if (card.history.length) {
      lines.push(" History, newest first:");
      for (const h of card.history) {
        const look = h.lookAgain.kind + (h.lookAgain.detail ? `, ${h.lookAgain.detail}` : "");
        lines.push(`  ${h.date} · ${h.option} · look again: ${look} · [reason] ${statementsText(h.reason, ui, false)}`);
      }
    } else {
      lines.push(` Option: ${ui.noOptionYet}`);
    }
  }
  return lines.join("\n");
}

const BY_CLICK = "Marking, sorting and picking an option happen on the card, by the person's click. The assistant has no tool for sorting or picking and does not recommend an outcome or an option.";

/**
 * What comes next, as data. One place decides it, for the assistant's guidance and for the preview.
 * kinds: free · question · click · stays · reason · lookAgain · resume · done
 */
export function nextAsk(vm, focus) {
  const atSwitch = () => Object.values(vm.cards).find((c) => c.type === "debt" && c.isDebt && c.status.key === "no option yet");
  if (!focus || focus.kind === "inventory") return { kind: "free", empty: !Object.keys(vm.cards).length };
  if (focus.kind === "situation") {
    const open = vm.situation.fields.find((f) => f.open);
    if (open) return { kind: "question", card: "situation", field: open, step: "situation" };
    const waiting = atSwitch();
    return waiting ? { kind: "resume", card: waiting.id } : { kind: "done", what: "situation" };
  }
  const card = vm.cards[focus.id];
  if (!card) return { kind: "free", empty: false };
  if (card.type === "finding") {
    const open = card.fields.find((f) => f.open);
    if (open) return { kind: "question", card: card.id, field: open, step: "finding" };
    if (!card.outcome) return { kind: "click", what: "sort", card: card.id };
    return { kind: "done", what: "finding", card: card.id };
  }
  if (!card.isDebt) {
    // First what has no answer at all; if all that is left is marked "to ask", it stays a finding for now.
    const missing = card.fields.filter((f) => card.missing.includes(f.q));
    const unanswered = missing.find((f) => !f.statements.length);
    if (unanswered) return { kind: "question", card: card.id, field: unanswered, step: "three" };
    return { kind: "stays", card: card.id, field: missing[0] };
  }
  if (!card.history.length) {
    const openSituation = vm.situation.fields.find((f) => f.open);
    if (openSituation) return { kind: "question", card: "situation", field: openSituation, step: "situation", back: card.id };
    const openSwitch = card.switch.fields.find((f) => f.open);
    if (openSwitch) return { kind: "question", card: card.id, field: openSwitch, step: "switch" };
    return { kind: "click", what: "option", card: card.id };
  }
  const newest = card.history[0];
  if (!newest.complete) return { kind: "reason", card: card.id, option: newest.option };
  if (!newest.lookAgain.chosen) return { kind: "lookAgain", card: card.id, line: newest };
  return { kind: "done", what: "history", card: card.id, line: newest };
}

export const REASON_QUESTION = "Why this option?";
export const LOOK_AGAIN_QUESTION = "When do you want to look again: at the next review, on a trigger, or on a date?";

/** The same, as short text for the assistant. Stated as facts, with the tool's wording to use. */
export function nextStep(vm, focus) {
  const w = vm.words;
  const ask = nextAsk(vm, focus);
  const question = (q, extra = []) => [`Next question, in the tool's wording, one question only: "${q}"`, ...extra].join("\n");
  const hint = (f) => (f.hint ? [`A hint that may be added: "${f.hint}"`] : []);
  const somethingElse = "Next question: whether they noticed something else, or want to go on with another card.";

  switch (ask.kind) {
    case "free":
      return [
        ask.empty ? "The inventory is empty." : "No card is in focus.",
        `Next question: what the person wants to do now: describe their situation ("${w.situation.line}"), capture something they noticed, or go on with a card.`,
        BY_CLICK,
      ].join("\n");
    case "question":
      if (ask.step === "situation") {
        return question(ask.field.q, [
          ...(ask.back ? [`This belongs to the situation ("${w.situation.line}"), which the switch of card ${ask.back} builds on.`] : []),
          'Write the answer with card "situation". Roles, not names.',
        ]);
      }
      if (ask.step === "finding") return question(ask.field.q, [...hint(ask.field), "If they do not know, the field stays open.", BY_CLICK]);
      if (ask.step === "three") {
        return question(ask.field.q, [
          ...hint(ask.field),
          `If they do not know or have to ask someone: write their words with the marking "to ask". The tool's line for this: "${w.debtItem.missing}"`,
          "Never fill a gap with your own idea.",
        ]);
      }
      return question(ask.field.q, [...hint(ask.field), `Step "${w.switch.title}": ${w.switch.line}`]);
    case "click":
      if (ask.what === "sort") {
        return [`The finding is written down. The person sorts it on the card ("${w.ui.sortQuestion}").`, "Say in one short sentence that they can mark and sort it on the card. Do not suggest an outcome.", BY_CLICK].join("\n");
      }
      return [
        `The switch is answered. The tool's line now: "${w.options.line}"`,
        "The four options are on the card and the person picks there. Do not point at one.",
        `If they ask which one to pick: the choice is theirs. The lines next to the options are a thinking aid, not a rule ("${w.options.aid}").`,
      ].join("\n");
    case "stays":
      return [
        `"${ask.field.q}" is marked "to ask", so it does not count as named yet.`,
        `The tool's line for this: "${w.debtItem.missing}"`,
        "Do not fill it in. " + somethingElse,
      ].join("\n");
    case "reason":
      return [`The person picked "${ask.option}" on the card.`, question(REASON_QUESTION), 'Write the answer with field "reason". It goes into History.'].join("\n");
    case "lookAgain":
      return [`The reason is written. ${question(LOOK_AGAIN_QUESTION)}`, 'Write the answer with set_look_again. "next review" is the default if they have no preference.'].join("\n");
    case "resume":
      return `The situation is described. Card ${ask.card} is at the switch: go on there with show_card.`;
    default:
      if (ask.what === "situation") return "The situation is described. Next question: whether they noticed something they want to capture.";
      if (ask.what === "history") {
        const look = ask.line.lookAgain.kind + (ask.line.lookAgain.detail ? ", " + ask.line.lookAgain.detail : "");
        return `The history line is complete: ${ask.line.option} · look again: ${look}. ${somethingElse}`;
      }
      return `The finding is sorted. ${somethingElse}`;
  }
}

/** The inventory as short text for the assistant. */
export function describeInventory(vm) {
  const ui = vm.words.ui;
  const lines = [`Inventory · model ${vm.modelVersion} · ${vm.today}`];
  for (const col of vm.columns) {
    lines.push(`${col.title}: ${col.ids.length ? "" : ui.nothingHere}`);
    for (const id of col.ids) {
      const c = vm.cards[id];
      const state = c.type === "finding" ? c.outcome || ui.notSortedYet : c.status.key;
      lines.push(`  ${c.id} · ${c.title} · ${state}`);
    }
  }
  if (vm.notKept.length) {
    lines.push(`${ui.notKept}: ${vm.notKept.map((id) => `${id} (${vm.cards[id].outcome})`).join(" · ")}`);
  }
  return lines.join("\n");
}

export function describeFocus(vm) {
  if (vm.focus.kind === "situation") return describeSituation(vm);
  if (vm.focus.kind === "card" && vm.cards[vm.focus.id]) return describeCard(vm, vm.cards[vm.focus.id]);
  return describeInventory(vm);
}
