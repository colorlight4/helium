# Helium · UX debt tool

Code of the tool that belongs to a master's thesis about UX debt: how a designer with limited decision power
and few resources can name it, find who decides, and keep track. The tool takes a person through the process
model in a chat and shows the inventory as cards.

State: research preview. Slice 0.1.0 on model 0.9 (draft). 26 automated checks pass. It has not yet run in a
real chat app. The model is a research draft, and nothing here shows that it works.

## What is where

| Path | What it is |
|---|---|
| `app/` | The tool as an extension for Claude Desktop: a local MCP server with a card view (MCP App). Start with `app/README.md`. |
| `skill/ux-debt-tool/` | The earlier form without a view: one `SKILL.md` that guides the same conversation as text (preview 0.1). It has not been brought in line with the slice. |
| `design/` | The first sketch, six boards. A proposal, not a signed-off design. |
| `OPEN-CHOICES.md` | Choices the code had to make where the model is silent, and open questions about the tool. Felix decides them. |
| `CLAUDE.md` | The rules for working on this code with an AI assistant. |

## Start

```
cd app
npm install
npm test        # builds, then runs all checks
npm run pack    # writes the .mcpb file for Claude Desktop
```

Node 22.12 or newer, and Chrome, Chromium or Edge for the checks of the card.

## Two things to know

- The repository holds code and an invented example. No real names of people, companies or products, no
  interview material, and no inventory from real use.
- Design decisions are made by Felix and recorded in his thesis project. This repository shows what is built,
  and `OPEN-CHOICES.md` shows what is not decided.
