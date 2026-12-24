# Working on the UX debt tool

This repository holds the tool of Felix' master's thesis: a working aid that takes a designer through a
process model for UX debt in a chat and shows the inventory as cards. The tool is the core of the design
contribution of the thesis. The model, its words and every design choice are Felix'. You build what he
decides, and you say so when a task needs a choice that is not made yet.

Talk to Felix in German (gender with a colon, as in Designer:innen). Everything in the repository is English:
code, comments, words on screen, commit messages, documents.

## Where things are

- `README.md` says what is in which folder. `app/README.md` says how the tool is built, how to build, test
  and pack it, and what its known limits are.
- `OPEN-CHOICES.md` lists the choices that are not yours to make. It is loaded at the end of this file.
- State: slice 0.1.0 on model 0.9 (draft). 26 automated checks pass. It has not yet run in a real chat app.

## Commands

Run them in `app/`. Node 22.12 or newer.

- `npm install`, once.
- `npm test` builds and runs all checks. The checks of the card need Chrome, Chromium or Edge; `CHROME_PATH`
  names another place. A missing browser is a failure, not a pass.
- `npm run test:rules`, `npm run test:server`, `npm run test:view` run one part each.
- `npm run pack` writes the `.mcpb` file that Felix installs in Claude Desktop.

## What must stay true

The tool is only worth something if what stands in the inventory is the person's and not the assistant's.
These seven rules carry that.

1. **The assistant never decides.** Sorting a finding, setting a marking, taking or refusing a suggested
   wording and picking an option happen only by the person's click on the card. Never give the assistant a
   tool that does one of these, and never make a `ui_*` tool visible to it.
2. **Rules live in code.** Threshold, states and what may follow what are in `app/src/rules.js`, applied in
   `app/src/actions.js`. Every action happens whole or not at all. What the assistant is told to do is a
   request, not a lock: never move a rule from the code into its instructions.
3. **The card's words come from one file.** Every word on the card is in `app/model/model.json`: the model's
   words in their blocks, the tool's own words in the block `ui`. Nothing is worded in the view, apart from
   three technical error messages in `app/view/main-mcp.js`. The model's words are fixed: no synonyms, no
   rewording. The text for the assistant is in `app/src/server.js` and `app/src/vm.js`; where it quotes a
   question of the model, it matches the file word for word.
4. **The person's words stay.** A suggested wording stands beside them, uses only what they said and adds no
   fact. The inventory file records where each statement came from and who made each change: the person by
   click, or the assistant from the person's words.
5. **History only grows.** A history line that has its reason is never changed or removed.
6. **No number, no ranking, no priority, no advice.** The tool orders by state and date only. It does not say
   which outcome fits or how a debt item should be fixed. Whether it may ever point to an option is open
   (W-3); today it does not.
7. **Data stays on the person's computer.** One file, no network call, no telemetry, no account. The card is
   one self-contained page that loads nothing from outside.

Rules 1, 2, 4, 5 and the second half of 7 have checks in `app/test/`. Rules 3 and 6 have none: they depend on
you. If a task cannot be done without breaking a rule, stop and tell Felix. Never weaken or remove a check to
get a change through.

## Choices are Felix'

- When a task needs a choice about behaviour, words or layout that is not decided, do not settle it silently.
  Build the smallest version that can be undone, add an entry to `OPEN-CHOICES.md`, and name it in your reply.
- A new word on the card, or a changed one, is always such a choice.
- Do not decide an entry of `OPEN-CHOICES.md` yourself and do not remove one.
- The model is a research draft. In no text, on screen or in documents, describe the model or the tool as
  proven or effective.

## Keeping it checkable

- A changed rule comes with a rule check. A new or changed tool comes with a server check. A new thing to
  press on the card comes with a view check.
- Run `npm test` before every commit. In your reply say what ran, what failed and what you did not run.
- Chat apps and their standards change fast. Before you rely on how MCP Apps, MCPB packages or Claude Desktop
  behave, read the current documentation instead of trusting memory: the specification and docs in the
  GitHub repository `modelcontextprotocol/ext-apps`, the manifest and CLI docs in `modelcontextprotocol/mcpb`,
  and the Claude docs on connectors and desktop extensions.
- What was only read in documentation and not seen on a real account stays marked as not checked
  (`OPEN-CHOICES.md`, part 3). Do not write "works in Claude Desktop" before Felix has seen it there.

## What never goes into this repository

- No real names of people, companies or products. No interview material, no participant data, no documents of
  the thesis. The example is invented (Hollowbrook Seeds) and stays invented.
- No inventory from real use: `inventory.json`, `backups/`, `.card-key`.
- This holds for code, tests, fixtures, pictures, commit messages and issues alike.

## Commits

- Small commits, one change each, in English, saying what changed and why.
- A commit you wrote carries your co-author line (`Co-Authored-By:`). Add it if your settings do not. Felix
  reports the share of AI work in his thesis from this history, so never leave it out and never put it on
  work that is his.
- Each package handed to Felix for a try in his Claude gets its own version number. 0.1.0 is the first slice.
- Commit, push or publish only when Felix asks.

@OPEN-CHOICES.md
