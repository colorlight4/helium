// UX debt tool · layer 3 and 4 joined: the tools the assistant talks through, and the card it shows.
// The assistant gets tools that write. The decisions (sorting, picking an option) are tools that
// only the card can call, after the person pressed a button. The assistant never sees those.

import { McpServer } from "@modelcontextprotocol/server";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { run, WRITE_FIELDS } from "./actions.js";
import { wireVm } from "./vm.js";
import { RuleError, TOOL_VERSION } from "./rules.js";

export const VIEW_URI = "ui://ux-debt-tool/card.html";

export function instructionsFor(model) {
  return `UX debt tool (research preview, process model ${model.modelVersion}). A designer uses it to capture what they noticed in a product, sort it, name the three things that turn a finding into a debt item, find who decides, pick one of four options and keep a history. Everything is stored in a file on their own computer.

Your part: you write down and you ask. You do not judge and you do not decide.
1. Write the person's own words. Do not improve, shorten or complete them. If a tighter wording would help, pass it as "suggestion": the card keeps their words until they accept it there.
2. Never fill a gap. What the person does not know stays open, or is written in their words with the marking "to ask". A finding that stays a finding is a valid result.
3. One question at a time. Each tool result names the next question in the tool's wording. Use that wording.
4. Sorting a finding and picking an option happen on the card, by the person's click. You have no tool for them. Do not recommend an outcome or an option, do not rank items, give no scores. If they ask what to pick: the choice is theirs, and the lines next to the options are a thinking aid, not a rule.
5. A marking (observed, suspected, to ask) is the person's. Pass one only if they named it themselves, or "to ask" if they said they do not know. Never derive it from how they phrase things. They can set it with one click on the card.
6. The card appears in the chat after every tool call. Do not repeat what is on it. Reply in one or two short sentences.
7. People by role, not by name, and no customer data. At the start, say once: "${model.ui.privacy}"
8. The tool's words (questions, options, labels) are English. If the person writes another language, answer in theirs and keep the tool's words as they are.`;
}

const FIELD_HELP = `Fields.
On "situation": decides (Who actually decides?) · reaches (Through whom does something reach them?).
On a finding: what (What did you notice?) · where (Where in the product?) · source (How do you know?).
On a debt item card: shouldBe (What should it be like, and who says so?) · costUsers (What does it cost users?) · cause (What probably causes it?) · decidesFormally (Who decides formally?) · onBoard (Who needs to be on board for it to happen? Including informal.) · reason (why the person picked the option; goes into History) · shortName and product (plain labels, only if the person names them).`;

export function createServer({ model, viewHtml, store, now = () => new Date().toISOString() }) {
  const server = new McpServer({ name: "ux-debt-tool", title: model.ui.toolName, version: TOOL_VERSION }, { instructions: instructionsFor(model) });

  // Second lock for the decisions, next to hiding their tools from the assistant: the card gets a key
  // with the data it draws (structured content, which the standard keeps out of what the assistant
  // reads) and sends it back with every click. A call without it is refused.
  let key = null;
  const clickKey = () => (key ||= store.clickKey());

  const fail = (error) => {
    const known = error instanceof RuleError;
    if (!known) console.error("[ux-debt-tool]", error);
    return {
      isError: true,
      content: [{ type: "text", text: known ? `Not done: ${error.message}` : `The tool failed: ${error && error.message ? error.message : String(error)}` }],
    };
  };

  function perform(side, name, args) {
    const nowIso = now();
    const state = store.load(nowIso);
    const result = run(side, name, state, model, args, nowIso, { dataFile: store.file });
    if (result.changed) store.save(state);
    return result;
  }

  /** A tool of the assistant: it writes or shows, and the card appears in the chat. */
  function chatTool(name, config, toArgs = (a) => a) {
    registerAppTool(
      server,
      name,
      { ...config, _meta: { ui: { resourceUri: VIEW_URI, ...(config.ui || {}) } } },
      async (args) => {
        try {
          const { vm, text } = perform("chat", name, toArgs(args || {}));
          return { content: [{ type: "text", text }], structuredContent: { vm: wireVm(vm), key: clickKey() } };
        } catch (error) {
          return fail(error);
        }
      },
    );
  }

  // Where the person is looking, so that the card stays there after a click.
  const focus = z
    .object({ kind: z.enum(["inventory", "card", "situation"]), id: z.string().optional() })
    .optional();

  /** A tool of the card: called when the person presses a button. Hidden from the assistant. */
  function clickTool(name, description, shape) {
    registerAppTool(
      server,
      name,
      {
        title: name,
        description: `${description} Called by the card when the person presses a button. Not available to the assistant.`,
        inputSchema: z.object({ clickKey: z.string(), focus, ...shape }),
        _meta: { ui: { resourceUri: VIEW_URI, visibility: ["app"] } },
      },
      async ({ clickKey: given, ...args }) => {
        try {
          if (given !== clickKey()) {
            throw new RuleError("This can only be done on the card, by the person's own click.", "click-only");
          }
          const { vm, text } = perform("click", name, args);
          return { content: [{ type: "text", text }], structuredContent: { vm: wireVm(vm), context: text, key: clickKey() } };
        } catch (error) {
          return fail(error);
        }
      },
    );
  }

  const marking = z
    .enum(model.markings)
    .optional()
    .describe('Only if the person named the marking themselves, or "to ask" if they said they do not know. Never derive it from their phrasing. Otherwise leave it out: they set it with one click on the card.');

  // ------------------------------------------------------------ tools of the assistant

  chatTool("open_inventory", {
    title: "UX debt inventory",
    description:
      "Open the person's UX debt inventory and show it in the chat. Use this first whenever the person wants to work with the UX debt tool, see their inventory, or go on with their UX debt in a new chat. Changes nothing. The result lists the cards and names the next question.",
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true },
    ui: { entrypoints: [{ type: "global" }] },
  });

  chatTool("capture_finding", {
    title: "Capture a finding",
    description:
      "Write down one new finding: something the person noticed in the product, in their own words. One call per new finding. To add something to a card that exists, use write_on_card instead. Pass only what the person said. The card then shows in the chat, where the person marks and sorts it themselves.",
    inputSchema: z.object({
      what: z.string().describe("What the person noticed, in their own words. Keep their wording."),
      where: z.string().optional().describe("Where in the product. Only if they already said it."),
      source: z.string().optional().describe("How they know. Only if they already said it."),
      marking,
    }),
  });

  chatTool("write_on_card", {
    title: "Write on a card",
    description: `Write what the person just said onto a card, in their own words: one entry per statement and field. If their answer covers several fields or cards, pass several entries in one call. Never write something the person did not say, and never fill an open field yourself.\n${FIELD_HELP}`,
    inputSchema: z.object({
      entries: z
        .array(
          z.object({
            card: z.string().describe('The card: an id from the tool results (for example "f2" or "d1"), or "situation".'),
            field: z.enum(WRITE_FIELDS).describe("Where it belongs. See the field list in the description."),
            said: z.string().describe("The person's own words for this field. Keep their wording."),
            suggestion: z
              .string()
              .optional()
              .describe("Optional. A tighter wording built only from the person's own words, if theirs is long or unclear. It is shown next to their words and they choose on the card. Leave out when their words are fine."),
            marking,
            replaces: z.string().optional().describe('Optional. The id of a statement on that field (for example "s7") that the person corrected with these words.'),
          }),
        )
        .min(1)
        .max(12)
        .describe("What the person said, split by field. Usually one entry."),
    }),
  });

  chatTool(
    "take_back",
    {
      title: "Take a statement back",
      description:
        "Remove one statement from a card that was written by mistake or in the wrong field. Only when the person says so, or to move something you put in the wrong field. Sorting, options and history lines cannot be taken back.",
      inputSchema: z.object({ statement: z.string().describe('The id of the statement, for example "s7".') }),
    },
  );

  chatTool("set_look_again", {
    title: "Look again",
    description:
      "Write when the person wants to look at a debt item again. It belongs to the newest history line of the card, so the person has picked an option on the card before. Use their answer, do not choose for them.",
    inputSchema: z.object({
      card: z.string().describe('The debt item card, for example "d1".'),
      kind: z.enum(model.history.lookAgain.map((k) => k.id)).describe('"next review" is the default.'),
      detail: z.string().optional().describe('For "on trigger": the event, and where they will notice it. For "on date": the date as YYYY-MM-DD. Leave out for "next review".'),
    }),
  });

  chatTool("show_card", {
    title: "Show a card",
    description: 'Show one card in the chat without changing anything, so the person can go on with it or press its buttons. Pass a card id from the tool results, or "situation".',
    inputSchema: z.object({ card: z.string().describe('A card id, for example "d1", or "situation".') }),
    annotations: { readOnlyHint: true },
  });

  // ------------------------------------------------------------ tools of the card (the person's clicks)

  clickTool("ui_get_state", "Read the current inventory for the card.", {});
  clickTool("ui_sort_finding", "Sort a finding.", {
    findingId: z.string(),
    outcome: z.enum(model.sort.outcomes.map((o) => o.id)),
    joinId: z.string().optional(),
  });
  clickTool("ui_set_marking", "Mark a statement.", { statementId: z.string(), marking: z.enum(model.markings) });
  clickTool("ui_resolve_suggestion", "Accept or decline a suggested wording.", { statementId: z.string(), use: z.boolean() });
  clickTool("ui_pick_option", "Pick one of the four options.", { debtId: z.string(), option: z.enum(model.options.list.map((o) => o.id)) });

  // ------------------------------------------------------------ the card itself

  registerAppResource(
    server,
    model.ui.toolName,
    VIEW_URI,
    { description: "Card and inventory of the UX debt tool.", mimeType: RESOURCE_MIME_TYPE },
    async () => ({
      contents: [
        {
          uri: VIEW_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: viewHtml,
          _meta: { ui: { prefersBorder: true, availableDisplayModes: ["inline", "fullscreen"] } },
        },
      ],
    }),
  );

  return server;
}
