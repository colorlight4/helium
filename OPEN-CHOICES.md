# Open choices

The process model does not settle everything a tool has to do. Where it is silent, the code had to pick
something. Those picks are listed here, together with open questions about the tool as a whole. Felix decides
them. Until he has, each one is provisional: it can be built on, but it is not settled, and it is not changed
without him.

How this file is used:

- A task needs a choice about behaviour, words or layout that is not listed here? Build the smallest version
  that can be undone, add it to part 1 with the next free number, and tell Felix.
- Nobody but Felix decides an entry, and no entry is deleted. When he has decided, the entry moves to part 4
  with the date and his decision. His reasons are recorded in his thesis project, not here.
- Numbers are not reused. S1 to S12 and the W numbers are the same as in the build report and the plan of
  the thesis project.

## 1 Provisional choices in the code (slice 0.1.0)

Taken from model 0.9: steps, questions, options, markings and the sentence about the threshold. Everything in
this table goes beyond that.

| No. | What the code does today | Why it is a question |
|---|---|---|
| S1 | Threshold: a thing counts as named when it has a statement that is not marked "to ask". Statements without a marking count. | The model says a finding stays a finding when one of the three things is missing or unknown. Whether "to ask" means unknown is written nowhere. |
| S2 | "becomes a debt item" creates a card that is called "still a finding" until the threshold is met ("n of 3 things named"). The finding and the card are two entries that point to each other. | Sorting comes before the threshold. The words "still a finding" are new. One entry or two is open (W-9). |
| S3 | A finding can be sorted again as long as nothing is written on its card. After that it cannot. | It protects the history, at the price that a mistake can no longer be corrected. |
| S4 | "joins an existing one" needs an open debt item. The finding then appears on that card under "What shows it". | The heading is new. Whether a finding may only join an open item is not in the model. |
| S5 | The situation is asked for before the switch at the latest. Then the conversation goes back to the card. | The model starts with the situation. The tool lets a person start with a finding. That this works better is an assumption, not a result. |
| S6 | A pick without a reason can be replaced. Once it has a reason the line stays, and a new pick is added below it ("Choose again"). | When a history line counts as finished. |
| S7 | Look again: "next review" is the default. "on trigger" needs the event, "on date" needs the date. "defer deliberately" shows in "Waiting" as "parked". | The default is set by the code. "parked" comes from the playbook, not from the model picture. |
| S8 | Only a click sets a marking. The assistant passes one on only when the person named it themselves, or "to ask" when they say they do not know. Where, source and reason carry no marking. | A marking read out of phrasing ("I think") would be the assistant's judgement, not the person's. Whether the assistant may pass on a marking at all is open. |
| S9 | A suggested wording stands beside the person's words. After "Use this" the card shows the suggestion, and their words stay stored. | Where each statement comes from has to stay visible. |
| S10 | Findings sorted as "passed on", "fixed individually", "fixed in passing" or "discarded" are folded away under "Not kept". | Whether they count as part of the inventory. The words "Not kept" are new. |
| S11 | Words that are not from the model. On the card (block `ui` in `app/model/model.json`), among them: "UX debt tool", "research preview", "From the tool:", "What happens with this finding?", "no option yet". Asked by the assistant in the chat (constants in `app/src/vm.js`): "Why this option?" and "When do you want to look again: at the next review, on a trigger, or on a date?" | New words are Felix' to decide. The name of the tool is open (W-6). |
| S12 | Short name and product are optional and never asked for. | Without them the title of a card is the wording of the finding. |

## 2 Open questions about the tool

| No. | Question | What stands today |
|---|---|---|
| W-2 | The profile of the tool: what is its core, what does it deliberately not do, which assumptions are built in? | A proposal exists in the thesis project and is not decided. Until it is, the scope is the slice plus the parts listed under "Not in this slice" in `app/README.md`, each when Felix asks for it. Nothing else without asking him. |
| W-3 | The switch: may the tool say on its own which option fits the two answers, or does it only show all four? | All four are shown with their lines and the sentence "This is a thinking aid, not a rule." The assistant is told not to recommend one. |
| W-4, W-7 | The form of the tool: does the extension for Claude Desktop stay, or does a hosted connector or a version without a view take its place? Which chat apps besides Claude? | This package runs in Claude Desktop only. Rules and view do not depend on how the server is reached. Keep it that way. |
| W-6 | The name of the tool, and the new words on the card. | Working name "UX debt tool". See S11. |
| W-9 | "becomes a debt item": one entry that changes, or two entries that point to each other? | Two. See S2. |

## 3 Read in documentation, not seen on a real account

Vendor documentation as of 24 December 2026. Nothing here has been tried in Felix' Claude yet. An item leaves
this list only when someone has seen it happen, with the date and the version of the chat app.

| No. | Assumption |
|---|---|
| A1 | The package installs in Claude Desktop. |
| A2 | Claude Desktop shows the view of a locally installed extension in the chat. The documentation says "local servers" and does not name `.mcpb` packages. |
| A3 | The view takes over font and colours, light and dark. |
| A4 | After a click the assistant learns what was pressed. |
| A5 | The click tools stay hidden from the assistant. |
| A6 | The large view opens. |
| A7 | The data is still there in a new chat. |

Also open: whether the language model keeps to its eight instructions in a real conversation, how tall a card
may get in the chat, and how earlier cards behave when a chat is opened again.

If A2 does not hold, the proposed way out is to reach the same server as a hosted connector. Rules and view
stay as they are.

## 4 Decided

Nothing yet.
