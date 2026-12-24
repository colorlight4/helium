// UX debt tool · what happens when the person presses something on the card.
// The same code runs inside the chat app (backend: the tool's server) and in the standalone preview
// (backend: the same rules, in the page).

import model from "../model/model.json";
import { wordsOf } from "../src/vm.js";
import { renderApp } from "./render.js";

// The card carries the model's words itself; the server sends only the person's content.
const WORDS = wordsOf(model);
const withWords = (vm) => (vm.words ? vm : { ...vm, words: WORDS });

function focusKey(el, root) {
  if (!el || !root.contains(el) || !el.dataset) return null;
  const holder = el.closest("[data-id],[data-card],[data-col]");
  return JSON.stringify([holder ? holder.dataset.id || holder.dataset.card || holder.dataset.col : "", { ...el.dataset }]);
}

export function createController(root, backend, { afterDraw } = {}) {
  const st = { vm: null, ui: { focus: null, busy: false, error: null } };
  let queue = Promise.resolve();

  function draw() {
    const keepFocus = focusKey(document.activeElement, root);
    const open = new Set([...root.querySelectorAll("details[open]")].map((d) => d.className));
    renderApp(root, { vm: st.vm, ui: st.ui, env: backend.env(), on });
    root.querySelectorAll("details").forEach((d) => {
      if (open.has(d.className)) d.open = true;
    });
    if (keepFocus) {
      const again = [...root.querySelectorAll("button")].find((b) => focusKey(b, root) === keepFocus);
      if (again && !again.disabled) again.focus({ preventScroll: true });
    }
    if (afterDraw) afterDraw(st);
  }

  /** One call to the backend at a time, in the order of the clicks. */
  function act(name, args, { tellAssistant = true, quiet = false } = {}) {
    queue = queue.then(async () => {
      if (!quiet) {
        st.ui.busy = true;
        st.ui.error = null;
        draw();
      }
      try {
        const { vm, context } = await backend.call(name, { focus: st.ui.focus || undefined, ...args });
        st.vm = withWords(vm);
        st.ui.focus = vm.focus;
        if (tellAssistant && context) backend.tellAssistant(context);
      } catch (error) {
        if (!quiet) st.ui.error = error && error.message ? error.message : String(error);
      }
      st.ui.busy = false;
      draw();
    });
    return queue;
  }

  const on = {
    mark: (statementId, marking) => act("ui_set_marking", { statementId, marking }),
    suggestion: (statementId, use) => act("ui_resolve_suggestion", { statementId, use }),
    sort: (findingId, outcome, joinId) => {
      st.ui.joinFor = null;
      st.ui.showOther = null;
      return act("ui_sort_finding", { findingId, outcome, joinId });
    },
    pick: (debtId, option) => {
      st.ui.selected = { ...(st.ui.selected || {}), [debtId]: null };
      st.ui.again = { ...(st.ui.again || {}), [debtId]: false };
      return act("ui_pick_option", { debtId, option });
    },
    go: async (focus, wantFullscreen) => {
      if (wantFullscreen && backend.env().mode !== "fullscreen") await backend.requestMode("fullscreen");
      return act("ui_get_state", { focus });
    },
    close: async () => {
      await backend.requestMode("inline");
      draw();
    },
    ui: (patch) => {
      Object.assign(st.ui, patch);
      draw();
    },
  };

  return {
    /** A result of the assistant's tool call arrived: show what it points at. */
    show(vm) {
      st.vm = withWords(vm);
      st.ui.focus = vm.focus;
      st.ui.error = null;
      draw();
    },
    /** Read the current state again, silently (cards further up in the chat stay current). */
    refresh() {
      if (!st.vm || st.ui.busy) return Promise.resolve();
      return act("ui_get_state", {}, { tellAssistant: false, quiet: true });
    },
    fail(message) {
      st.ui.error = message;
      draw();
    },
    /** Forget what was selected or opened on the card (the preview uses this when it starts over). */
    reset() {
      st.ui = { focus: null, busy: false, error: null };
    },
    redraw: draw,
    state: st,
  };
}
