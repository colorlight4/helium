// UX debt tool · layer 2: rules as code.
// Pure functions, no I/O, no dependencies. Runs in Node (server) and in the browser (preview).
// The model itself (words, questions, options) is data: model/model.json.

export const SCHEMA_VERSION = 1;
export const TOOL_VERSION = "0.1.0";

export const ACTOR_CLICK = "person, by click";
export const ACTOR_CHAT = "assistant, from the person's words in the chat";

export class RuleError extends Error {
  constructor(message, code = "rule") {
    super(message);
    this.name = "RuleError";
    this.code = code;
  }
}

/** A new, empty inventory. */
export function newInventory(model, nowIso) {
  return {
    schemaVersion: SCHEMA_VERSION,
    modelVersion: model.modelVersion,
    toolVersion: TOOL_VERSION,
    createdAt: nowIso,
    updatedAt: nowIso,
    counters: { f: 0, d: 0, s: 0, h: 0 },
    situation: { decides: [], reaches: [], updated: null },
    findings: [],
    debtItems: [],
    log: [],
  };
}

export function dateOf(nowIso) {
  return String(nowIso).slice(0, 10);
}

function nextId(state, prefix) {
  state.counters[prefix] = (state.counters[prefix] || 0) + 1;
  return prefix + state.counters[prefix];
}

function clean(value) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function logEvent(state, nowIso, actor, action, ref, detail) {
  state.log.push({ at: nowIso, actor, action, ref, ...(detail ? { detail } : {}) });
  state.updatedAt = nowIso;
}

// ---------------------------------------------------------------- lookups

export function findFinding(state, id) {
  return state.findings.find((f) => f.id === id) || null;
}

export function findDebt(state, id) {
  return state.debtItems.find((d) => d.id === id) || null;
}

export function lastHistory(debt) {
  return debt.history.length ? debt.history[debt.history.length - 1] : null;
}

const SITUATION_FIELDS = ["decides", "reaches"];
const FINDING_FIELDS = ["what", "where", "source"];
const FRONT_FIELDS = ["shouldBe", "costUsers", "cause"];
const SWITCH_FIELDS = ["decidesFormally", "onBoard"];
const DEBT_LABELS = ["shortName", "product"];

/** Every list of statements in the inventory, with a description of where it sits. */
function statementLists(state) {
  const out = [];
  for (const field of SITUATION_FIELDS) out.push({ list: state.situation[field], target: "situation", field });
  for (const f of state.findings) {
    for (const field of FINDING_FIELDS) out.push({ list: f[field], target: f.id, field });
  }
  for (const d of state.debtItems) {
    for (const field of FRONT_FIELDS) out.push({ list: d.front[field], target: d.id, field });
    for (const field of SWITCH_FIELDS) out.push({ list: d.switch[field], target: d.id, field });
    for (const h of d.history) out.push({ list: h.reason, target: d.id, field: "reason", historyId: h.id });
  }
  return out;
}

export function findStatement(state, statementId) {
  for (const entry of statementLists(state)) {
    const index = entry.list.findIndex((s) => s.id === statementId);
    if (index >= 0) return { ...entry, index, statement: entry.list[index] };
  }
  return null;
}

/** Resolve a target id and a field name to the list of statements it names. */
function resolveField(state, target, field) {
  if (target === "situation") {
    if (!SITUATION_FIELDS.includes(field)) {
      throw new RuleError(`The situation has the fields ${SITUATION_FIELDS.join(", ")}, not "${field}".`, "field");
    }
    return { kind: "situation", list: state.situation[field], single: false };
  }
  const finding = findFinding(state, target);
  if (finding && FINDING_FIELDS.includes(field)) {
    return { kind: "finding", finding, list: finding[field], single: field === "what" };
  }
  if (finding && !finding.debtId) {
    throw new RuleError(
      `A finding has the fields ${FINDING_FIELDS.join(", ")}. "${field}" belongs to a debt item card. ` +
        'There is no such card yet: the person sorts the finding on the card first ("becomes a debt item").',
      "not-sorted",
    );
  }
  // A finding that became a card: its other fields live on that card.
  const debt = finding ? findDebt(state, finding.debtId) : findDebt(state, target);
  if (debt) {
    if (FRONT_FIELDS.includes(field)) return { kind: "debt", debt, list: debt.front[field], single: false };
    if (SWITCH_FIELDS.includes(field)) return { kind: "debt", debt, list: debt.switch[field], single: false };
    if (field === "reason") {
      const line = lastHistory(debt);
      if (!line) {
        throw new RuleError(
          "There is no history line yet. The person picks one of the four options on the card first. The reason belongs to that line.",
          "no-history",
        );
      }
      return { kind: "debt", debt, list: line.reason, single: false, historyId: line.id };
    }
    if (FINDING_FIELDS.includes(field)) {
      const origin = findFinding(state, debt.fromFinding);
      return { kind: "finding", finding: origin, list: origin[field], single: field === "what" };
    }
    throw new RuleError(`"${field}" is not a field of a debt item card.`, "field");
  }
  throw new RuleError(`There is no card "${target}" in this inventory.`, "target");
}

// ---------------------------------------------------------------- writing what the person said

function makeStatement(state, model, { said, suggestion, marking }, nowIso) {
  const text = clean(said);
  if (!text) throw new RuleError("Nothing to write: the person's words are empty.", "empty");
  if (marking != null && !model.markings.includes(marking)) {
    throw new RuleError(`The markings are ${model.markings.join(", ")}. "${marking}" is not one of them.`, "marking");
  }
  const suggested = clean(suggestion);
  return {
    id: nextId(state, "s"),
    text,
    marking: marking ?? null,
    by: "person",
    raw: null,
    suggestion: suggested && suggested !== text ? suggested : null,
    at: nowIso,
  };
}

/** Step 2: a new finding, in the person's words. Only "what" is needed. */
export function captureFinding(state, model, { what, where, source, marking }, nowIso) {
  const finding = {
    id: nextId(state, "f"),
    date: dateOf(nowIso),
    what: [],
    where: [],
    source: [],
    outcome: null,
    sortedOn: null,
    joins: null,
    debtId: null,
  };
  finding.what.push(makeStatement(state, model, { said: what, marking }, nowIso));
  if (clean(where)) finding.where.push(makeStatement(state, model, { said: where }, nowIso));
  if (clean(source)) finding.source.push(makeStatement(state, model, { said: source }, nowIso));
  state.findings.push(finding);
  logEvent(state, nowIso, ACTOR_CHAT, "finding captured", finding.id, finding.what[0].text);
  return finding;
}

/**
 * Write one statement onto a card, in the person's words.
 * `suggestion` is an optional tighter wording; it never replaces the person's words by itself.
 */
export function writeStatement(state, model, { target, field, said, suggestion, marking, replaces }, nowIso) {
  const place = resolveField(state, target, field);
  const statement = makeStatement(state, model, { said, suggestion, marking }, nowIso);
  let replaced = null;
  if (replaces) {
    const index = place.list.findIndex((s) => s.id === replaces);
    if (index < 0) throw new RuleError(`There is no statement "${replaces}" in ${target}.${field}.`, "statement");
    replaced = place.list.splice(index, 1, statement)[0];
  } else if (place.single && place.list.length) {
    replaced = place.list.splice(0, place.list.length, statement)[0];
  } else {
    place.list.push(statement);
  }
  if (target === "situation") state.situation.updated = dateOf(nowIso);
  logEvent(state, nowIso, ACTOR_CHAT, replaced ? "statement replaced" : "statement written", `${target}.${field}`, {
    statementId: statement.id,
    text: statement.text,
    ...(replaced ? { replacedText: replaced.text } : {}),
  });
  return statement;
}

/** Take back one statement that was written by mistake. The log keeps what it said. */
export function removeStatement(state, { statementId }, nowIso) {
  const found = findStatement(state, statementId);
  if (!found) throw new RuleError(`There is no statement "${statementId}".`, "statement");
  if (found.field === "what") {
    throw new RuleError("What the person noticed is the finding itself. It can be replaced, not removed.", "single");
  }
  if (found.field === "reason" && found.list.length === 1) {
    throw new RuleError("A history line keeps its reason. It can be replaced, not removed.", "history");
  }
  const [removed] = found.list.splice(found.index, 1);
  logEvent(state, nowIso, ACTOR_CHAT, "statement taken back", `${found.target}.${found.field}`, { statementId, text: removed.text });
  return found;
}

/** Short name and product of a debt item card, and the stage of its newest history line. Plain labels. */
export function setLabel(state, { target, field, value }, nowIso) {
  const debt = findDebt(state, target);
  if (!debt) throw new RuleError(`There is no debt item card "${target}".`, "target");
  const text = clean(value);
  if (!text) throw new RuleError("Nothing to write: the label is empty.", "empty");
  if (DEBT_LABELS.includes(field)) {
    debt[field] = text;
  } else if (field === "stage") {
    const line = lastHistory(debt);
    if (!line) throw new RuleError("There is no history line yet, so there is no stage to name.", "no-history");
    line.stage = text;
  } else {
    throw new RuleError(`"${field}" is not a label of a debt item card.`, "field");
  }
  logEvent(state, nowIso, ACTOR_CHAT, "label set", `${target}.${field}`, text);
  return debt;
}

// ---------------------------------------------------------------- what only the person decides

export function setMarking(state, model, { statementId, marking }, nowIso, actor = ACTOR_CLICK) {
  if (!model.markings.includes(marking)) {
    throw new RuleError(`The markings are ${model.markings.join(", ")}.`, "marking");
  }
  const found = findStatement(state, statementId);
  if (!found) throw new RuleError(`There is no statement "${statementId}".`, "statement");
  found.statement.marking = marking;
  logEvent(state, nowIso, actor, "marking set", `${found.target}.${found.field}`, { statementId, marking });
  return found;
}

/** "Use this" or "Keep mine" for a suggested wording. */
export function resolveSuggestion(state, { statementId, use }, nowIso) {
  const found = findStatement(state, statementId);
  if (!found) throw new RuleError(`There is no statement "${statementId}".`, "statement");
  const s = found.statement;
  if (!s.suggestion) throw new RuleError("There is no suggested wording on this statement.", "no-suggestion");
  if (use) {
    s.raw = s.text;
    s.text = s.suggestion;
    s.by = "suggestion accepted";
  }
  const offered = s.suggestion;
  s.suggestion = null;
  logEvent(state, nowIso, ACTOR_CLICK, use ? "suggestion accepted" : "own words kept", `${found.target}.${found.field}`, {
    statementId,
    offered,
  });
  return found;
}

export function debtHasContent(debt) {
  return (
    FRONT_FIELDS.some((f) => debt.front[f].length) ||
    SWITCH_FIELDS.some((f) => debt.switch[f].length) ||
    debt.history.length > 0 ||
    Boolean(debt.shortName || debt.product)
  );
}

/** Sort: the outcome of a finding. Only the person decides it. */
export function sortFinding(state, model, { findingId, outcome, joinId }, nowIso) {
  const finding = findFinding(state, findingId);
  if (!finding) throw new RuleError(`There is no finding "${findingId}".`, "target");
  if (!model.sort.outcomes.some((o) => o.id === outcome)) {
    throw new RuleError(`"${outcome}" is not an outcome of sorting.`, "outcome");
  }
  const BECOMES = "becomes a debt item";
  const JOINS = "joins an existing one";

  if (finding.outcome === BECOMES && outcome !== BECOMES) {
    const draft = findDebt(state, finding.debtId);
    if (draft && debtHasContent(draft)) {
      throw new RuleError(
        "This finding already has a card with content. It stays a finding until the three things are named, so there is nothing to undo.",
        "locked",
      );
    }
    if (draft) state.debtItems.splice(state.debtItems.indexOf(draft), 1);
    finding.debtId = null;
  }

  if (outcome === JOINS) {
    const target = findDebt(state, joinId);
    if (!target || target.id === finding.debtId || target.closure || !threshold(target).passed) {
      throw new RuleError("Choose the debt item this finding joins.", "join");
    }
    finding.joins = target.id;
  } else {
    finding.joins = null;
  }

  if (outcome === BECOMES && !finding.debtId) {
    const debt = {
      id: nextId(state, "d"),
      fromFinding: finding.id,
      date: dateOf(nowIso),
      shortName: null,
      product: null,
      front: { shouldBe: [], costUsers: [], cause: [] },
      switch: { decidesFormally: [], onBoard: [] },
      history: [],
      closure: null,
    };
    state.debtItems.push(debt);
    finding.debtId = debt.id;
  }

  finding.outcome = outcome;
  finding.sortedOn = dateOf(nowIso);
  logEvent(state, nowIso, ACTOR_CLICK, "finding sorted", finding.id, { outcome, ...(finding.joins ? { joins: finding.joins } : {}) });
  return finding;
}

/**
 * The threshold between finding and debt item: three things named.
 * A thing counts as named when it has a statement that is not marked "to ask".
 * (Glossary: if one is missing or unknown, the finding stays a finding. "Suspected" is enough.)
 */
export function threshold(debt) {
  const missing = FRONT_FIELDS.filter((field) => !debt.front[field].some((s) => s.text && s.marking !== "to ask"));
  return { passed: missing.length === 0, missing };
}

/** Options: one of four ways to act. Only the person picks. */
export function pickOption(state, model, { debtId, option }, nowIso) {
  const debt = findDebt(state, debtId);
  if (!debt) throw new RuleError(`There is no debt item card "${debtId}".`, "target");
  if (!model.options.list.some((o) => o.id === option)) {
    throw new RuleError(`"${option}" is not one of the four options.`, "option");
  }
  if (debt.closure) throw new RuleError("This item is closed.", "closed");
  if (!threshold(debt).passed) {
    throw new RuleError("The three things are not named yet, so this is still a finding. Options are for debt items.", "threshold");
  }
  const pending = lastHistory(debt);
  // A line without a reason is not finished yet: picking again replaces it. A line with a reason stays for good.
  if (pending && pending.reason.length === 0) {
    debt.history.pop();
    logEvent(state, nowIso, ACTOR_CLICK, "unfinished pick replaced", debt.id, { was: pending.option });
  }
  const fallback = model.history.lookAgain.find((k) => k.default) || model.history.lookAgain[0];
  const line = {
    id: nextId(state, "h"),
    date: dateOf(nowIso),
    option,
    stage: null,
    reason: [],
    lookAgain: { kind: fallback.id, detail: "", chosen: false },
    by: ACTOR_CLICK,
  };
  debt.history.push(line);
  logEvent(state, nowIso, ACTOR_CLICK, "option picked", debt.id, { option, historyId: line.id });
  return line;
}

/** When to look again: belongs to the newest history line. The person says it, the assistant writes it. */
export function setLookAgain(state, model, { debtId, kind, detail }, nowIso) {
  const debt = findDebt(state, debtId);
  if (!debt) throw new RuleError(`There is no debt item card "${debtId}".`, "target");
  const line = lastHistory(debt);
  if (!line) throw new RuleError("There is no history line yet. The person picks an option on the card first.", "no-history");
  if (!model.history.lookAgain.some((k) => k.id === kind)) {
    throw new RuleError(`Look again is one of: ${model.history.lookAgain.map((k) => k.id).join(", ")}.`, "kind");
  }
  const text = clean(detail);
  if (kind !== "next review" && !text) {
    throw new RuleError(kind === "on date" ? "A date is needed." : "The trigger is needed: what happens, and where the person will notice it.", "detail");
  }
  line.lookAgain = { kind, detail: kind === "next review" ? "" : text, chosen: true };
  logEvent(state, nowIso, ACTOR_CHAT, "look again set", debt.id, line.lookAgain);
  return line;
}

// ---------------------------------------------------------------- derived, never stored

/** Where a debt item card stands. Derived from the card, never kept as a field. */
export function debtStatus(model, debt) {
  const th = threshold(debt);
  if (debt.closure) return { column: "closed", key: "closed", isDebt: true, missing: [] };
  if (!th.passed) return { column: "findings", key: "still a finding", isDebt: false, missing: th.missing };
  const line = lastHistory(debt);
  if (!line) return { column: "open", key: "no option yet", isDebt: true, missing: [] };
  const waiting = model.history.waiting[line.option];
  if (waiting) return { column: "waiting", key: waiting, option: line.option, isDebt: true, missing: [] };
  return { column: "open", key: line.option, option: line.option, isDebt: true, missing: [] };
}

/** True when the newest history line still waits for its reason. */
export function reasonPending(debt) {
  const line = lastHistory(debt);
  return Boolean(line && line.reason.length === 0);
}

export const FIELDS = { SITUATION_FIELDS, FINDING_FIELDS, FRONT_FIELDS, SWITCH_FIELDS, DEBT_LABELS };
