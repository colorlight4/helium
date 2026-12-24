// UX debt tool · the card inside the chat app (MCP App).
// Gets the result of the assistant's tool call, draws it, and sends the person's clicks to the tool's
// server through tools that the assistant cannot see.

import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { createController } from "./controller.js";

const MODES = ["inline", "fullscreen"];
const app = new App({ name: "UX debt tool card", version: "0.1.0" }, { availableDisplayModes: MODES });
const root = document.getElementById("root");

let key = null;
let host = {};
const diag = { card: "0.1.0" };

function textOf(result) {
  return (result.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
}

function takeHost(ctx) {
  if (!ctx) return;
  host = { ...host, ...ctx };
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles && ctx.styles.css && ctx.styles.css.fonts) applyHostFonts(ctx.styles.css.fonts);
  const inset = ctx.safeAreaInsets;
  if (inset) document.body.style.padding = `${inset.top}px ${inset.right}px ${inset.bottom}px ${inset.left}px`;
  diag["display"] = `${host.displayMode || "?"} (available: ${(host.availableDisplayModes || []).join(", ") || "not told"})`;
  diag["theme"] = host.theme || "not told";
  diag["platform"] = host.platform || "not told";
  diag["host styles"] = host.styles && host.styles.variables ? `${Object.keys(host.styles.variables).length} variables` : "none";
}

const backend = {
  async call(name, args) {
    const result = await app.callServerTool({ name, arguments: { clickKey: key || "", ...args } });
    if (result.isError) {
      diag["last click"] = `refused: ${textOf(result)}`;
      throw new Error(textOf(result) || "The tool did not answer.");
    }
    const data = result.structuredContent || {};
    if (data.key) key = data.key;
    diag["last click"] = `${name}: ok`;
    if (data.vm) noteVm(data.vm);
    return data;
  },
  async requestMode(mode) {
    try {
      const result = await app.requestDisplayMode({ mode });
      host.displayMode = result.mode;
      diag["display"] = `${host.displayMode} (available: ${(host.availableDisplayModes || []).join(", ") || "not told"})`;
    } catch (error) {
      diag["display request"] = `failed: ${error && error.message ? error.message : error}`;
    }
  },
  tellAssistant(text) {
    app.updateModelContext({ content: [{ type: "text", text }] }).then(
      () => {
        diag["context to assistant"] = `sent ${new Date().toLocaleTimeString()}`;
      },
      (error) => {
        diag["context to assistant"] = `failed: ${error && error.message ? error.message : error}`;
      },
    );
  },
  env() {
    const available = host.availableDisplayModes || [];
    return { mode: host.displayMode === "fullscreen" ? "fullscreen" : "inline", canFullscreen: available.includes("fullscreen"), diag };
  },
};

function noteVm(vm) {
  diag["tool"] = `${vm.toolVersion} · model ${vm.modelVersion}`;
  diag["data file"] = vm.dataFile || "not told";
  diag["changes in file"] = vm.rev;
}

const controller = createController(root, backend);

// Handlers first, then connect: the host sends the result once, right after the handshake.
app.ontoolresult = (result) => {
  if (result.isError) return controller.fail(textOf(result));
  const data = result.structuredContent || {};
  if (data.key) key = data.key;
  if (data.vm) {
    noteVm(data.vm);
    controller.show(data.vm);
    // The result may be from earlier (a card further up, or a reopened chat): read the current state.
    controller.refresh();
  }
};
app.ontoolcancelled = () => controller.fail("The tool call was cancelled.");
app.onhostcontextchanged = (ctx) => {
  takeHost(ctx);
  controller.redraw();
};
app.onteardown = async () => ({});
app.onerror = (error) => {
  diag["card error"] = String(error && error.message ? error.message : error);
};

let lastRefresh = 0;
function refreshSoon() {
  const now = Date.now();
  if (now - lastRefresh < 2000) return;
  lastRefresh = now;
  controller.refresh();
}
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refreshSoon());
window.addEventListener("focus", refreshSoon);
root.addEventListener("pointerenter", refreshSoon);

app
  .connect()
  .then(() => {
    const info = app.getHostVersion();
    diag["host"] = info ? `${info.name} ${info.version}` : "not told";
    takeHost(app.getHostContext());
    controller.redraw();
  })
  .catch((error) => controller.fail(`The card could not connect to the chat app: ${error && error.message ? error.message : error}`));
