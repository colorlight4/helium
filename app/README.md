# UX debt tool · research preview 0.1.0

A thin slice of the tool for the process model for UX debt (model 0.9, draft). It runs inside a chat app:
the person talks to the assistant, the assistant writes their words on a card, and the person decides on the
card by click. The inventory is one file on the person's computer.

This is a research preview. It was checked with automated tests and in a small test host, not yet in a real
chat app.

## How it is built

Four layers. Each one can change without the others.

| Layer | Where | What it holds |
|---|---|---|
| Model as data | `model/model.json` | Every word of the model and of the card: steps, questions, options, markings, column names. A new draft of the model changes this file first (see "Known limits"). |
| Rules as code | `src/rules.js` | Threshold, sorting, options, history that only grows, look again, suggestions. No text, no screen. |
| Conversation | `src/actions.js`, `src/vm.js`, `src/server.js` | What the assistant can do (six tools), what only a click can do (five tools), and what the assistant is told after each step. |
| View | `view/` | The card in the chat, the inventory and the card page in full size, light and dark. |

Other files: `src/store.js` (the inventory file, backups, the card's key), `src/main.js` (start over stdio),
`view/main-mcp.js` (the card inside a chat app), `view/main-preview.js` (the same card as a page without a
chat app), `view/sample.js` (the invented example), `tools/chrome.mjs` (finds the browser for the view test
and the pictures), `tools/icon.mjs` (draws `icon.png`), `tools/hot-check.mjs` (one check of the preview page).

## Who can do what

The assistant's tools: `open_inventory`, `capture_finding`, `write_on_card`, `take_back`, `set_look_again`,
`show_card`. None of them sorts a finding, sets a marking by itself, picks an option or closes anything.

The card's tools: `ui_get_state`, `ui_sort_finding`, `ui_set_marking`, `ui_resolve_suggestion`,
`ui_pick_option`. They are registered with `visibility: ["app"]`, so a chat app that follows the MCP Apps
standard does not show them to the assistant. As a second lock each of them needs a key that only the card
receives.

Every entry in the log of the inventory file says who did it: `person, by click` or
`assistant, from the person's words in the chat`.

## Build, test, pack

Node 22.12 or newer for building and testing. The view test and the picture tools need Chrome, Chromium or
Edge. They look in the usual places on macOS, Linux and Windows; `CHROME_PATH` names another place. Without a
browser the view test fails. It does not skip.

```
npm install
npm run build        # dist/view.html, dist/preview.html, bundle/
npm test             # builds, then all 26 checks: rules, the built server over stdio, the card in a test host
npm run test:rules   # the 12 rule checks only, no build, no browser
npm run test:server  # the 7 checks of the built server
npm run test:view    # the 7 checks of the card, with a browser pressing the buttons
npm run pack         # ux-debt-tool-<version>.mcpb
npm run shots        # walks through the preview and takes pictures into shots/
```

Everything the build writes (`dist/`, `bundle/`, `shots/`, the `.mcpb` file) stays out of version control.

The version is written in five places: `package.json`, `manifest.json`, `TOOL_VERSION` in `src/rules.js` and
twice in `view/main-mcp.js`. The build stops when they disagree.

`UXDEBT_SERVER=/path/to/server/index.js node --test test/protocol.test.mjs` runs the server checks against an
unpacked copy of the bundle.

`SLOW_CARD_MS=600 npm run test:view` holds back every answer to the card by 600 ms, to repeat the card checks as
on a slow computer.

## Data

The inventory is `~/ux-debt-tool/inventory.json` (`UXDEBT_DATA_DIR` changes the folder). It is read before
every action and written after every change. `backups/` keeps the file from before the first change of each
day and the previous version. A file that cannot be read is reported and never overwritten.

## Trying it in Claude Desktop

Not checked yet on a real account. The menu names come from the vendor's documentation of 24 December 2026.

1. `npm run pack`, then open the `.mcpb` file with a double click. If nothing happens: Settings > Extensions >
   Advanced settings > Install Extension…
2. In a new chat: `Open my UX debt inventory.`
3. Say something you noticed, with an invented case, or your own with roles instead of names.

What to look at: Does a card appear in the chat, or only text? Does the list of tools show six, and none that
starts with `ui_`? Does the assistant know what was pressed on the card? Does "Open inventory" open the large
view? Is everything still there in a new chat?

## Not in this slice

The review ritual, closing an item, the decision brief, export, stage labels, a setting for the data folder,
a starting prompt.

## Known limits

- **Some of the model's words are also names in code and values in the file.** Titles, lines, questions and
  labels can change in `model/model.json` alone. The names of outcomes, options, markings and the kinds of
  "look again" are different: the inventory file stores them as they are, and six of them are written out in
  `src/rules.js`, `src/vm.js` and `view/render.js` ("becomes a debt item", "joins an existing one", "stays a
  finding", "to ask", "next review", "on date"). Renaming one of these needs a change in code and a way to
  carry over inventories that were stored before. A new step in the model needs code in any case.
- **Part of what the assistant says is worded in code.** Its instructions, the descriptions of its tools and
  the notes it gets after each step are in `src/server.js` and `src/vm.js`. Two questions it asks in the chat
  are constants there ("Why this option?" and the question about looking again), and `FIELD_HELP` in
  `src/server.js` repeats ten questions of the model. They match `model/model.json` today; no check compares
  them.
- **Which question the assistant really asks is not enforced.** It is told the next question in the tool's
  wording after every step. Nothing stops it from asking another one.
- **The manifest names Node 18 or newer** for running the packed server. The libraries it is built from ask
  for Node 20. It was run on Node 22 only.
- **No check for two of the rules:** that every word on the card comes from `model/model.json`, and that the
  tool shows no number, ranking or priority.
