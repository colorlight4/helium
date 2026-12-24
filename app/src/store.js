// UX debt tool · where the inventory lives: one JSON file on the person's own computer.
// Read before every action, written after every change. A broken file is never overwritten.

import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { newInventory, SCHEMA_VERSION, RuleError } from "./rules.js";

export const FILE_NAME = "inventory.json";

function expandHome(p) {
  if (p === "~") return os.homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) return path.join(os.homedir(), p.slice(2));
  return p;
}

/** Folder of the data file. Default: a folder "ux-debt-tool" in the home folder. */
export function dataDir(env = process.env) {
  const configured = String(env.UXDEBT_DATA_DIR || "").trim();
  // An unfilled placeholder from the installer (like "${user_config.data_dir}") counts as not set.
  if (configured && !configured.includes("${")) return path.resolve(expandHome(configured));
  return path.join(os.homedir(), "ux-debt-tool");
}

export function createStore({ dir, model }) {
  const file = path.join(dir, FILE_NAME);

  function load(nowIso) {
    if (!fs.existsSync(file)) return newInventory(model, nowIso);
    let state;
    try {
      state = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      throw new RuleError(
        `The inventory file cannot be read (${file}). Nothing was changed. The folder "backups" next to it holds earlier versions.`,
        "file",
      );
    }
    if (!state || typeof state !== "object" || !Array.isArray(state.findings) || !Array.isArray(state.debtItems)) {
      throw new RuleError(`The file ${file} is not an inventory of this tool. Nothing was changed.`, "file");
    }
    if (state.schemaVersion > SCHEMA_VERSION) {
      throw new RuleError(`The inventory file was written by a newer version of the tool (${file}). Nothing was changed.`, "file");
    }
    state.counters ||= { f: 0, d: 0, s: 0, h: 0 };
    state.situation ||= { decides: [], reaches: [], updated: null };
    state.log ||= [];
    return state;
  }

  function save(state) {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file)) {
      // One copy per day of how the file looked before that day's first change, plus the version just before this one.
      const backups = path.join(dir, "backups");
      fs.mkdirSync(backups, { recursive: true });
      const day = path.join(backups, `inventory-before-${new Date().toISOString().slice(0, 10)}.json`);
      if (!fs.existsSync(day)) fs.copyFileSync(file, day);
      fs.copyFileSync(file, path.join(backups, "inventory-previous.json"));
    }
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1) + "\n", "utf8");
    fs.renameSync(tmp, file);
  }

  /**
   * The card gets this key with what it draws and sends it back with every click.
   * It is kept in the data folder so that cards from earlier chats still work after a restart.
   */
  function clickKey() {
    const keyFile = path.join(dir, ".card-key");
    try {
      const existing = fs.readFileSync(keyFile, "utf8").trim();
      if (existing.length >= 16) return existing;
    } catch {}
    const key = randomBytes(18).toString("base64url");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(keyFile, key + "\n", { encoding: "utf8", mode: 0o600 });
    return key;
  }

  return { file, dir, load, save, clickKey };
}
