// UX debt tool · drawing the card and the inventory.
// Draws what the view model says. No rules here: what is a debt item, which buttons exist and what
// they are called is decided by the rules and the model file.

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Which part of a card is being worked on. Only used to keep the card in the chat short. */
function stepOf(card) {
  if (card.type === "finding") return "finding";
  if (!card.isDebt) return "three";
  if (!card.history.length && card.switch.fields.some((f) => f.open)) return "switch";
  if (!card.history.length || !card.history[0].complete) return "options";
  return "history";
}

// ---------------------------------------------------------------- statements and fields

function chips(s, ctx) {
  return h(
    "span",
    { class: "chips", role: "group", "aria-label": "Marking" },
    ctx.vm.words.markings.map((m) =>
      h(
        "button",
        { class: "chip", type: "button", "data-m": m, "aria-pressed": String(s.marking === m), "data-act": "mark", onclick: () => ctx.on.mark(s.id, m) },
        h("span", null, m),
      ),
    ),
  );
}

function statement(s, field, ctx) {
  const ui = ctx.vm.words.ui;
  return h(
    "div",
    { class: "st", "data-marking": s.marking || "", "data-id": s.id },
    h("div", { class: "st-row" }, h("span", { class: "st-text" }, s.text), field.markable ? chips(s, ctx) : null),
    s.by === "suggestion accepted" ? h("div", { class: "prov" }, `${ui.wordingAccepted} · ${ui.yourWordsWere} “${s.raw}”`) : null,
    s.suggestion
      ? h(
          "div",
          { class: "sugg voice" },
          h("b", null, ui.fromTheTool),
          " ",
          ui.suggestedWording,
          h("span", { class: "w" }, `“${s.suggestion}”`),
          h(
            "div",
            { class: "btn-row" },
            h("button", { class: "btn", type: "button", "data-act": "use", onclick: () => ctx.on.suggestion(s.id, true) }, ui.useThis),
            h("button", { class: "btn", type: "button", "data-act": "keep", onclick: () => ctx.on.suggestion(s.id, false) }, ui.keepMine),
          ),
        )
      : null,
  );
}

function field(f, ctx) {
  const ui = ctx.vm.words.ui;
  return h(
    "div",
    { class: "field", "data-field": f.id },
    h("div", { class: "q" }, f.q, f.hint ? h("small", null, f.hint) : null),
    h("div", { class: "a" }, f.statements.length ? f.statements.map((s) => statement(s, f, ctx)) : h("div", { class: "open" }, ui.open)),
  );
}

function compactField(f, ctx) {
  const ui = ctx.vm.words.ui;
  const value = f.statements.length
    ? f.statements.flatMap((s, i) => [i ? " · " : null, h("span", { class: "st", "data-marking": s.marking || "" }, h("span", { class: "st-text" }, s.text))])
    : ui.open;
  return h("div", { class: "cline", "data-field": f.id }, h("span", { class: "k" }, f.q), h("span", { class: "v" + (f.statements.length ? "" : " open") }, value));
}

function fields(list, ctx, compact) {
  return list.map((f) => (compact ? compactField(f, ctx) : field(f, ctx)));
}

function section(n, title, line, ...content) {
  return h(
    "div",
    { class: "sec" },
    h("div", { class: "sec-h" }, n ? h("span", { class: "n", "aria-hidden": "true" }, n) : null, h("span", { class: "t" }, title), line ? h("span", { class: "l" }, line) : null),
    ...content,
  );
}

// ---------------------------------------------------------------- what only the person decides

function sortBlock(sort, ctx, note) {
  const { vm, ui: local, on } = ctx;
  const ui = vm.words.ui;
  const showOther = local.showOther === sort.findingId || sort.other.includes(sort.outcome);
  const joining = local.joinFor === sort.findingId;
  const press = (outcome) => {
    if (outcome === "joins an existing one") on.ui({ joinFor: joining ? null : sort.findingId });
    else on.sort(sort.findingId, outcome);
  };
  const button = (outcome) =>
    h("button", { class: "btn", type: "button", "data-act": "sort", "data-outcome": outcome, "aria-pressed": String(sort.outcome === outcome || (joining && outcome === "joins an existing one")), onclick: () => press(outcome) }, outcome);
  return h(
    "div",
    { class: "decide", "data-block": "sort" },
    h("div", { class: "btn-row" }, sort.main.map(button)),
    joining
      ? h(
          "div",
          { class: "join" },
          sort.joinTargets.length
            ? [h("div", { class: "ask" }, ui.joinWhich), h("div", { class: "btn-row" }, sort.joinTargets.map((t) => h("button", { class: "btn", type: "button", "data-act": "join", "data-target": t.id, onclick: () => on.sort(sort.findingId, "joins an existing one", t.id) }, t.name)))]
            : h("div", { class: "hint" }, ui.noDebtItemsYet),
        )
      : null,
    showOther
      ? h("div", { class: "btn-row", style: "margin-top:6px" }, sort.other.map(button))
      : h("button", { class: "btn quiet", type: "button", "data-act": "other", onclick: () => on.ui({ showOther: sort.findingId }) }, ui.otherOutcomes),
    h("div", { class: "hint byclick" }, note ? note + " " : "", ui.decidedByClick),
  );
}

function optionsBlock(card, ctx) {
  const { vm, ui: local, on } = ctx;
  const ui = vm.words.ui;
  const pending = card.options.pending;
  const selected = (local.selected && local.selected[card.id]) || pending;
  const canPick = selected && selected !== pending;
  return h(
    "div",
    { "data-block": "options" },
    h(
      "div",
      { class: "opts" },
      card.options.list.map((o) =>
        h(
          "button",
          { class: "opt", type: "button", "data-act": "select", "data-option": o.id, "aria-pressed": String(selected === o.id), onclick: () => on.ui({ selected: { ...(local.selected || {}), [card.id]: o.id } }) },
          h("span", { class: "on" }, o.id),
          h("span", { class: "ol" }, o.line),
        ),
      ),
    ),
    h(
      "div",
      { class: "opts-foot" },
      h("button", { class: "btn strong", type: "button", "data-act": "pick", disabled: !canPick, onclick: () => on.pick(card.id, selected) }, ui.pickThisOption),
      h("span", { class: "hint" }, pending && !canPick ? ui.sayWhyInChat : selected ? "" : ui.pickFirst),
    ),
    h("div", { class: "hint", style: "margin-top:6px" }, vm.words.options.aid, " ", ui.decidedByClick),
  );
}

function historyLine(line, ctx) {
  const w = ctx.vm.words;
  const look = line.lookAgain.kind + (line.lookAgain.detail ? `, ${line.lookAgain.detail}` : "");
  return h(
    "div",
    { class: "hline", "data-history": line.id },
    h("div", { class: "hh" }, h("span", { class: "d" }, line.date), h("span", { class: "o" }, line.option), h("span", { class: "la" }, `${w.history.lookAgainLabel}: ${look}`)),
    line.reason.length ? h("div", { class: "why" }, line.reason.map((s) => s.text).join(" · ")) : h("div", { class: "why open" }, `${w.ui.reasonOpen} · ${w.ui.sayWhyInChat}`),
  );
}

function historyBlock(card, ctx, compact) {
  const w = ctx.vm.words;
  const [newest, ...older] = card.history;
  return [
    historyLine(newest, ctx),
    older.length ? (compact ? h("details", { class: "older" }, h("summary", null, `${older.length} · ${w.history.title}`), older.map((l) => historyLine(l, ctx))) : older.map((l) => historyLine(l, ctx))) : null,
    h("div", { class: "hint", style: "margin-top:4px" }, w.history.note),
  ];
}

// ---------------------------------------------------------------- cards

function statePill(card, vm) {
  const ui = vm.words.ui;
  if (card.type === "finding") return h("span", { class: "pill" }, card.outcome || ui.notSortedYet);
  if (!card.isDebt) return h("span", { class: "pill" }, ui.stillAFinding);
  if (card.status.column === "waiting") return h("span", { class: "pill wait" }, card.status.key);
  return h("span", { class: "pill on" }, card.status.key);
}

function cardClass(card, base) {
  return [base, card.type === "debt" && card.isDebt ? "is-debt" : "", card.type === "debt" && card.status.column === "closed" ? "is-closed" : ""].filter(Boolean).join(" ");
}

function findingCard(card, ctx) {
  const w = ctx.vm.words;
  return h(
    "div",
    { class: cardClass(card, "card"), "data-card": card.id, "data-type": "finding" },
    h("div", { class: "card-head" }, h("div", { class: "ttl" }, h("div", { class: "kick" }, `${w.ui.finding} · ${card.date}`)), statePill(card, ctx.vm)),
    h("div", { class: "lead" }, fields(card.fields, ctx, false)),
    section(null, w.sort.title, w.ui.sortQuestion, sortBlock(card.sort, ctx)),
  );
}

function debtCard(card, ctx, full) {
  const w = ctx.vm.words;
  const ui = w.ui;
  const step = stepOf(card);
  const compact = (name) => !full && step !== name;
  const head = h(
    "div",
    { class: "card-head" },
    h(
      "div",
      { class: "ttl" },
      h("h2", null, card.title),
      h("div", { class: "meta" }, [card.isDebt ? w.debtItem.title : `${ui.finding} · ${card.named} ${ui.ofThreeNamed}`, card.product, card.date].filter(Boolean).join(" · ")),
    ),
    statePill(card, ctx.vm),
  );

  const front = [
    section(w.findings.n, card.finding.label, null, fields(card.finding.fields, ctx, !full)),
    card.sort ? section(null, w.sort.title, ui.sortQuestion, sortBlock(card.sort, ctx, ui.changeSorting)) : null,
    section(
      w.debtItem.n,
      w.debtItem.title,
      w.debtItem.line,
      fields(card.fields, ctx, compact("three")),
      card.isDebt ? null : h("div", { class: "voice", style: "margin-top:8px" }, h("b", null, ui.fromTheTool), " ", w.debtItem.missing, " ", ui.threeThingsInChat),
    ),
    card.evidence.length
      ? section(
          null,
          ui.evidence,
          null,
          card.evidence.map((e) =>
            h("div", { class: "ev st", "data-marking": e.marking || "" }, h("span", { class: "st-text" }, e.text), h("span", { class: "src" }, ` · ${ui.evidenceFrom} ${e.date}${e.source ? " · " + e.source : ""}`)),
          ),
        )
      : null,
  ];

  let back = [];
  if (card.isDebt) {
    const showOptions = card.options.enabled && (!card.history.length || card.options.pending || (ctx.ui.again && ctx.ui.again[card.id]));
    back = [
      section(w.switch.n, w.switch.title, w.switch.line, fields(card.switch.fields, ctx, compact("switch"))),
      step === "switch" && !full
        ? null
        : section(
            w.options.n,
            w.options.title,
            w.options.line,
            showOptions
              ? optionsBlock(card, ctx)
              : card.options.enabled
                ? h("button", { class: "btn", type: "button", "data-act": "again", onclick: () => ctx.on.ui({ again: { ...(ctx.ui.again || {}), [card.id]: true } }) }, ui.chooseAgain)
                : null,
          ),
      card.history.length ? section(w.history.n, w.history.title, w.history.line, historyBlock(card, ctx, !full)) : null,
    ];
  }

  return h(
    "div",
    { class: cardClass(card, "card"), "data-card": card.id, "data-type": "debt" },
    head,
    h("div", { class: "sides" + (full && back.length ? " two" : "") }, h("div", { class: "side" }, front), back.length ? h("div", { class: "side" }, back) : null),
  );
}

function situationCard(ctx, full) {
  const w = ctx.vm.words;
  return h("div", { class: "card", "data-card": "situation" }, h("div", { class: "card-head" }, h("div", { class: "ttl" }, h("h2", null, w.situation.title), h("div", { class: "meta" }, w.situation.line))), section(w.situation.n, w.situation.title, null, fields(ctx.vm.situation.fields, ctx, false)));
}

// ---------------------------------------------------------------- inventory

function tile(card, ctx) {
  return h(
    "button",
    { class: cardClass(card, "tile"), type: "button", "data-open": card.id, onclick: () => ctx.on.go({ kind: "card", id: card.id }, true) },
    h("span", { class: "tt" }, card.title),
    h("span", { class: "tm" }, statePill(card, ctx.vm), h("span", null, card.date)),
  );
}

function board(ctx) {
  const { vm } = ctx;
  const w = vm.words;
  return [
    h("div", { class: "inv-head" }, h("h1", null, w.inventory.title), h("div", { class: "l" }, w.sort.line)),
    h(
      "div",
      { class: "sit", "data-block": "situation" },
      h("div", { class: "sec-h" }, h("span", { class: "n", "aria-hidden": "true" }, w.situation.n), h("span", { class: "t" }, w.situation.title), h("span", { class: "l" }, w.situation.line)),
      fields(vm.situation.fields, ctx, false),
    ),
    h(
      "div",
      { class: "board" },
      vm.columns.map((col) =>
        h(
          "div",
          { class: "col", "data-col": col.id },
          h("div", { class: "col-h" }, h("div", { class: "t" }, h("span", null, col.title), h("span", { class: "c" }, col.ids.length)), h("div", { class: "l" }, col.line)),
          col.ids.length ? col.ids.map((id) => tile(vm.cards[id], ctx)) : h("div", { class: "none" }, w.ui.nothingHere),
          col.id === "findings" && vm.notKept.length ? h("details", { class: "notkept" }, h("summary", null, `${w.ui.notKept} · ${vm.notKept.length}`), vm.notKept.map((id) => tile(vm.cards[id], ctx))) : null,
        ),
      ),
    ),
  ];
}

function summary(ctx) {
  const { vm } = ctx;
  const w = vm.words;
  const ids = vm.columns.flatMap((c) => c.ids);
  const shown = ids.slice(0, 6);
  return h(
    "div",
    { class: "card", "data-card": "inventory" },
    h("div", { class: "card-head" }, h("div", { class: "ttl" }, h("h2", null, w.inventory.title), h("div", { class: "meta" }, w.sort.line))),
    h("div", { class: "counts" }, vm.columns.map((c) => h("div", { class: "count", "data-col": c.id }, h("div", { class: "c" }, c.ids.length), h("div", { class: "t" }, c.title)))),
    ids.length
      ? shown.map((id) => {
          const card = vm.cards[id];
          return h("button", { class: "row", type: "button", "data-open": id, onclick: () => ctx.on.go({ kind: "card", id }, false) }, h("span", { class: "mark" + (card.type === "debt" && card.isDebt ? " is-debt" : "") }), h("span", { class: "rt" }, card.title), statePill(card, vm));
        })
      : [h("div", { class: "kernel" }, w.kernel), h("div", { class: "hint" }, `${w.ui.nothingHere} ${w.ui.sayInChat}`)],
    ids.length > shown.length ? h("div", { class: "hint", style: "margin-top:6px" }, `${ids.length - shown.length} ${w.ui.andMore}`) : null,
  );
}

// ---------------------------------------------------------------- the whole view

function tech(ctx) {
  const lines = Object.entries(ctx.env.diag || {}).map(([k, v]) => `${k}: ${v}`);
  return h("details", { class: "tech" }, h("summary", null, ctx.vm.words.ui.technical), h("pre", null, lines.join("\n")));
}

export function renderApp(root, ctx) {
  const { vm, env, on } = ctx;
  root.replaceChildren();
  if (!vm) {
    root.append(h("div", { class: "app", "data-mode": env.mode }, h("div", { class: "loading" }, ctx.ui.error || "…")));
    return;
  }
  const w = vm.words;
  const ui = w.ui;
  const full = env.mode === "fullscreen" || !env.canFullscreen;
  const focus = ctx.ui.focus || vm.focus;
  const known = focus.kind === "card" ? vm.cards[focus.id] : null;
  const card = known && known.full ? known : null; // a tile only: the whole card is being fetched

  const top = h(
    "div",
    { class: "top" },
    h("span", { class: "name" }, ui.toolName),
    h("span", { class: "tag" }, ui.preview),
    h("span", { class: "tag" }, `model ${vm.modelVersion}`),
    h("span", { class: "sp" }),
    env.mode === "fullscreen" && focus.kind !== "inventory" ? h("button", { class: "btn", type: "button", "data-act": "inventory", onclick: () => on.go({ kind: "inventory" }, true) }, `← ${w.inventory.title}`) : null,
    env.mode === "fullscreen" ? h("button", { class: "btn", type: "button", "data-act": "close", onclick: () => on.close() }, ui.close) : null,
  );

  let body;
  if (focus.kind === "situation") body = h("div", { class: "cardpage narrow" }, situationCard(ctx, full));
  else if (card) body = h("div", { class: "cardpage" + (card.type === "finding" || !card.isDebt ? " narrow" : "") }, card.type === "finding" ? findingCard(card, ctx) : debtCard(card, ctx, full));
  else if (known) body = h("div", { class: "loading" }, known.title);
  else if (env.mode === "fullscreen") body = board(ctx);
  else body = env.canFullscreen ? summary(ctx) : board(ctx);

  const foot =
    env.mode !== "fullscreen" && env.canFullscreen
      ? h(
          "div",
          { class: "foot" },
          card && card.type === "debt" ? h("button", { class: "btn", type: "button", "data-act": "open-card", onclick: () => on.go({ kind: "card", id: card.id }, true) }, ui.openCard) : null,
          h("button", { class: "btn", type: "button", "data-act": "open-inventory", onclick: () => on.go({ kind: "inventory" }, true) }, ui.openInventory),
        )
      : null;

  root.append(
    h(
      "div",
      { class: "app" + (ctx.ui.busy ? " busy" : ""), "data-mode": env.mode, "data-focus": focus.kind === "card" ? focus.id : focus.kind },
      h(
        "div",
        { class: "wrap" },
        top,
        vm.showPrivacy ? h("div", { class: "voice note", "data-block": "privacy" }, h("b", null, ui.fromTheTool), " ", ui.privacy) : null,
        body,
        ctx.ui.error ? h("div", { class: "err", role: "alert" }, ctx.ui.error) : null,
        foot,
        tech(ctx),
      ),
    ),
  );
}
