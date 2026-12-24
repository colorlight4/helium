// A small test host: does for the card what a chat app does. Loads the card into a sandboxed frame,
// performs the handshake of the MCP Apps standard, hands it the tool result, forwards its tool calls
// to the real server (through window.__mcp, provided by the test), and records what it asks for.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

const hostStyles = (theme) =>
  theme === "dark"
    ? { "--color-background-primary": "#22201e", "--color-background-secondary": "#2b2927", "--color-text-primary": "#f3efe8", "--color-text-secondary": "#b9b2a6", "--color-border-primary": "#6a655d", "--color-border-secondary": "#45413c", "--font-sans": "Georgia, serif" }
    : { "--color-background-primary": "#fffdf8", "--color-background-secondary": "#f3efe6", "--color-text-primary": "#201d18", "--color-text-secondary": "#655f55", "--color-border-primary": "#b3ab9c", "--color-border-secondary": "#ddd6c8", "--font-sans": "Georgia, serif" };

// The test asks through a card's frame whether all its calls are answered. Messages between two windows keep
// their order, so when the reply arrives there, the card has taken every answer sent before it.
window.addEventListener("message", async (e) => {
  if (e.data !== "test: all answered?") return;
  const card = window.host.cards.find((c) => c.frame.contentWindow === e.source);
  while (card.running.size) await Promise.allSettled(card.running);
  setTimeout(() => e.source.postMessage("test: all answered", "*")); // after the bridge has sent the last answer
});

window.host = {
  cards: [],
  contexts: [],
  calls: [],
  theme: "light",
  /** The assistant calls a tool: the chat app runs it and shows its card. */
  async assistantCalls(name, args = {}) {
    const tools = (await window.__mcp("tools/list", {})).tools;
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    // What a chat app must do by the standard: tools without "model" in their visibility are not the assistant's.
    const visibility = tool._meta?.ui?.visibility;
    if (visibility && !visibility.includes("model")) throw new Error(`host: ${name} is not visible to the assistant`);
    const result = await window.__mcp("tools/call", { name, arguments: args });
    const html = (await window.__mcp("resources/read", { uri: tool._meta.ui.resourceUri })).contents[0].text;

    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.className = "card";
    const box = document.createElement("div");
    box.className = "turn";
    box.innerHTML = `<div class="said">assistant → ${name}</div>`;
    box.append(frame);
    document.getElementById("chat").append(box);

    const context = { theme: this.theme, displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], platform: "desktop", styles: { variables: hostStyles(this.theme) } };
    const bridge = new AppBridge(null, { name: "Test host", version: "0.1.0" }, { serverTools: {}, updateModelContext: { text: {} }, logging: {} }, { hostContext: context });
    const card = { name, frame, bridge, context, ready: false, sizes: [], running: new Set() };
    bridge.oncalltool = async (params) => {
      const called = tools.find((t) => t.name === params.name);
      const allowed = called && (!called._meta?.ui?.visibility || called._meta.ui.visibility.includes("app"));
      this.calls.push({ name: params.name, allowed });
      if (!allowed) throw new Error(`host: ${params.name} is not callable by the card`);
      const answer = window.__mcp("tools/call", params);
      card.running.add(answer);
      return answer.finally(() => card.running.delete(answer));
    };
    bridge.onupdatemodelcontext = async (params) => {
      this.contexts.push(params);
      return {};
    };
    bridge.onrequestdisplaymode = async ({ mode }) => {
      context.displayMode = mode;
      frame.classList.toggle("full", mode === "fullscreen");
      document.body.classList.toggle("has-full", mode === "fullscreen");
      queueMicrotask(() => bridge.sendHostContextChange({ displayMode: mode }));
      return { mode };
    };
    bridge.onsizechange = ({ height }) => {
      card.sizes.push(height);
      if (context.displayMode !== "fullscreen" && height) frame.style.height = `${Math.ceil(height)}px`;
    };
    bridge.oninitialized = () => {
      bridge.sendToolInput({ arguments: args });
      bridge.sendToolResult(result);
      card.ready = true;
    };
    await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
    frame.srcdoc = html;
    this.cards.push(card);
    return { isError: result.isError === true, text: (result.content || []).map((c) => c.text).join("\n") };
  },
  setTheme(theme) {
    this.theme = theme;
    document.documentElement.dataset.theme = theme;
    for (const card of this.cards) {
      card.context.theme = theme;
      card.bridge.sendHostContextChange({ theme, styles: { variables: hostStyles(theme) } });
    }
  },
};
