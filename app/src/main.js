// UX debt tool · entry point. Runs on the person's computer, started by the chat app, speaks over stdio.
// The model file and the card are packed into this file when it is built (see build.mjs).

import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import model from "../model/model.json";
import viewHtml from "../dist/view.html";
import { createServer } from "./server.js";
import { createStore, dataDir } from "./store.js";

const store = createStore({ dir: dataDir(), model });
const server = createServer({ model, viewHtml, store });

server
  .connect(new StdioServerTransport())
  .then(() => console.error(`[ux-debt-tool] ready · model ${model.modelVersion} · data file ${store.file}`))
  .catch((error) => {
    console.error("[ux-debt-tool] could not start:", error);
    process.exit(1);
  });
