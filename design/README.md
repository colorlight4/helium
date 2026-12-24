# Design

## sketch-0.1

The first sketch of the tool, drawn before any code (24 December 2026). Six boards:

| File | Board | Size |
|---|---|---|
| `Main.dc.html` | 1 Capture in chat | 1120 x 1180 |
| `Card.dc.html` | 2 Debt item card, front and back | 1240 x 760 |
| `Switch.dc.html` | 3 Switch and options | 800 x 860 |
| `Inventory.dc.html` | 4 Inventory, full screen | 1400 x 900 |
| `Ritual.dc.html` | 5 The ritual | 1120 x 800 |
| `Brief.dc.html` | 6 Decision brief and export | 820 x 900 |

How to read it:

- It is a proposal, not a signed-off design. Felix has not decided it.
- The slice in `app/` does not follow it everywhere: the slice takes font and colours from the chat app and
  uses a plain black and white look. Boards 5 and 6 show parts that are not built yet.
- Some words on the boards are not from the model and not in `app/model/model.json`. They are not decided
  (see `OPEN-CHOICES.md`, W-6).
- The files are boards of a design canvas. They are plain HTML with inline styles and can be read as such,
  but they do not open as pages on their own: the canvas that draws them is not part of this repository.
- The example is the invented shop Hollowbrook Seeds from the playbook, with its invented names.
