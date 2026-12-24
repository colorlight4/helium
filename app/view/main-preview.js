// UX debt tool · standalone preview.
// The same card, the same rules, but no chat app and no assistant: the questions the assistant would
// ask are shown below the card and you type the answers yourself. Nothing is stored.

import model from "../model/model.json";
import { run } from "../src/actions.js";
import { buildVm, nextAsk, wireVm, REASON_QUESTION, LOOK_AGAIN_QUESTION } from "../src/vm.js";
import { createController } from "./controller.js";
import { h } from "./render.js";
import { emptyState, sampleState } from "./sample.js";
import { SCHEMA_VERSION } from "../src/rules.js";

const now = () => new Date().toISOString();
const extra = { dataFile: "preview: nothing is stored" };
let state = sampleState(model);
let mode = "inline";
let capture = false;
let lastFocus = { kind: "inventory" };

const cardRoot = h("div");
const chat = h("div", { class: "pv-chat" });
const toldPre = h("pre", null, "Press something on the card.");
const told = h("details", { class: "pv-told" }, h("summary", null, "What the assistant is told after your click, and after it wrote something"), toldPre);
const bar = h("div", { class: "pv-bar" });
const pv = h("div", { class: "pv" }, bar, h("div", { class: "pv-frame" }, cardRoot), chat, told);
document.getElementById("root").append(pv);

const backend = {
  async call(name, args) {
    const result = run("click", name, state, model, args, now(), extra);
    return { vm: wireVm(result.vm), context: result.text };
  },
  async requestMode(next) {
    mode = next;
    pv.classList.toggle("full", mode === "fullscreen");
  },
  tellAssistant(text) {
    toldPre.textContent = text;
  },
  env() {
    return { mode, canFullscreen: true, diag: { preview: "no chat app, no assistant, nothing is stored", "tool rules": "the same code as in the chat app" } };
  },
};

const controller = createController(cardRoot, backend, { afterDraw: drawChat });

/** What the assistant would do with what you said: write it down, in your words. */
function say(name, args, then) {
  try {
    const result = run("chat", name, state, model, args, now(), extra);
    capture = false;
    toldPre.textContent = result.text;
    controller.show(wireVm(result.vm));
    if (then) then(result.vm);
  } catch (error) {
    controller.fail(error.message);
  }
}

function textForm(label, placeholder, onSay, options = {}) {
  const input = h("input", { type: options.date ? "date" : "text", placeholder, "aria-label": label, autocomplete: "off" });
  const unknown = options.canBeUnknown ? h("input", { type: "checkbox" }) : null;
  const form = h(
    "form",
    {
      onsubmit: (event) => {
        event.preventDefault();
        const value = input.value.trim();
        if (value) onSay(value, unknown ? unknown.checked : false);
      },
    },
    input,
    unknown ? h("label", null, unknown, "I do not know this yet (to ask)") : null,
    h("button", { class: "btn strong", type: "submit" }, "Say"),
  );
  return form;
}

function drawChat(st) {
  if (!st.vm) return;
  lastFocus = st.ui.focus || st.vm.focus;
  // The question comes from the whole inventory, the same way the assistant's guidance does.
  const vm = buildVm(state, model, st.ui.focus || st.vm.focus, now(), extra);
  const ask = capture ? { kind: "free" } : nextAsk(vm, vm.focus);
  const first = model.findings.fields[0].q;
  const parts = [];
  const who = (text) => h("div", { class: "who" }, text);
  const line = (text) => h("div", { class: "ask" }, text);
  const captureForm = () => textForm(first, "Type it in your words", (value) => say("capture_finding", { what: value }));
  const other = h("button", { class: "btn quiet", type: "button", onclick: () => ((capture = !capture), drawChat(st)) }, capture ? "Back to the card" : "I noticed something else");

  if (ask.kind === "resume") {
    say("show_card", { card: ask.card });
    return;
  }
  if (ask.kind === "free" || ask.kind === "done") {
    parts.push(who("The assistant would ask:"), line(first), captureForm());
    if (capture) parts.push(other);
  } else if (ask.kind === "question") {
    parts.push(
      who(`The assistant would ask${ask.back ? " (the situation comes before the switch)" : ""}:`),
      line(ask.field.q + (ask.field.hint ? `  (${ask.field.hint})` : "")),
      textForm(
        ask.field.q,
        "Type it in your words",
        (value, unknown) =>
          say("write_on_card", { entries: [{ card: ask.card, field: ask.field.id, said: value, marking: unknown ? "to ask" : undefined }] }, () => {
            if (ask.back) say("show_card", { card: ask.back });
          }),
        { canBeUnknown: ask.step === "three" },
      ),
      other,
    );
  } else if (ask.kind === "click") {
    parts.push(who("Your turn, on the card:"), line(ask.what === "sort" ? model.ui.sortQuestion : model.options.line), other);
  } else if (ask.kind === "stays") {
    parts.push(who("The assistant would say:"), line(model.debtItem.missing), other);
  } else if (ask.kind === "reason") {
    parts.push(who("The assistant would ask:"), line(REASON_QUESTION), textForm(REASON_QUESTION, "Type it in your words", (value) => say("write_on_card", { entries: [{ card: ask.card, field: "reason", said: value }] })), other);
  } else if (ask.kind === "lookAgain") {
    const setLook = (kind, detail) => say("set_look_again", { card: ask.card, kind, detail });
    parts.push(
      who("The assistant would ask:"),
      line(LOOK_AGAIN_QUESTION),
      h("div", { class: "btn-row", style: "margin-bottom:8px" }, h("button", { class: "btn", type: "button", onclick: () => setLook("next review") }, "next review")),
      textForm("on trigger", "on trigger: what happens, and where you will notice it", (value) => setLook("on trigger", value)),
      h("div", { style: "height:6px" }),
      textForm("on date", "", (value) => setLook("on date", value), { date: true }),
      other,
    );
  }
  chat.replaceChildren(...parts);
}

function start(next, focus = { kind: "inventory" }) {
  state = next;
  capture = false;
  controller.reset();
  toldPre.textContent = "Press something on the card.";
  const result = run("click", "ui_get_state", state, model, { focus }, now(), extra);
  controller.show(wireVm(result.vm));
}

const isDark = () => {
  const set = document.documentElement.dataset.theme;
  return set ? set === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
};

function setTheme(theme) {
  document.documentElement.style.colorScheme = theme;
  document.documentElement.dataset.theme = theme;
}

/** If the page is reloaded under you (a new version of the preview), what you typed is still there. */
function boot(kept) {
  const usable = kept && kept.inventory && kept.inventory.schemaVersion === SCHEMA_VERSION && Array.isArray(kept.inventory.findings);
  if (!usable) return start(state);
  if (kept.mode === "fullscreen") backend.requestMode("fullscreen");
  if (kept.theme === "light" || kept.theme === "dark") setTheme(kept.theme);
  try {
    start(kept.inventory, kept.focus);
  } catch {
    start(sampleState(model));
  }
}

bar.append(
  h("b", null, "Preview without the assistant."),
  h("span", null, "In the chat app the assistant asks and writes your answers on the card. Here you type them yourself. Nothing is stored."),
  h("span", { class: "sp" }),
  h("button", { class: "btn", type: "button", onclick: () => start(sampleState(model)) }, "Example (invented shop)"),
  h("button", { class: "btn", type: "button", onclick: () => start(emptyState(model, now())) }, "Start empty"),
  h("button", { class: "btn", type: "button", onclick: () => setTheme(isDark() ? "light" : "dark") }, "Light / dark"),
);

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ inventory: state, mode, theme: document.documentElement.dataset.theme || null, focus: lastFocus }));
if (hot?.ready) hot.ready(boot);
else boot(hot?.data ?? {});
