// Finds a Chrome-like browser on this computer and starts it. Used by the view test and the picture tools.
// CHROME_PATH wins. Without it, the usual places on macOS, Linux and Windows are tried in order.
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const home = os.homedir();
const env = process.env;
const PLACES = {
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    path.join(home, "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"],
  win32: [
    path.join(env.PROGRAMFILES || "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(env.LOCALAPPDATA || home, "Google\\Chrome\\Application\\chrome.exe"),
    path.join(env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
  ],
};

/** The browser's program file. Throws with a plain sentence when there is none: a missing browser must not look like a pass. */
export function findChrome() {
  const asked = env.CHROME_PATH;
  if (asked) {
    if (!existsSync(asked)) throw new Error(`CHROME_PATH is set to "${asked}", and there is no file there.`);
    return asked;
  }
  const found = (PLACES[process.platform] || []).find((p) => existsSync(p));
  if (!found) {
    throw new Error(
      "No Chrome, Chromium or Edge found in the usual places. The view test and the picture tools need one. " +
        'Set CHROME_PATH to the browser\'s program file, for example: CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test',
    );
  }
  return found;
}

/** Starts the browser without a window. */
export function launchChrome(args = []) {
  // Started by root on Linux (a container), Chrome only runs without its sandbox. Everywhere else the sandbox stays on.
  const asRoot = process.platform === "linux" && process.getuid?.() === 0;
  return puppeteer.launch({ executablePath: findChrome(), headless: true, args: [...(asRoot ? ["--no-sandbox"] : []), "--disable-gpu", ...args] });
}
