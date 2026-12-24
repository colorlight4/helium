// Draws icon.png (512 x 512) from the SVG below. Usage: node tools/icon.mjs
import { launchChrome } from "./chrome.mjs";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect x="96" y="150" width="340" height="250" rx="22" fill="#e7e7e7" stroke="#8a8a8a" stroke-width="8"/>
  <rect x="64" y="104" width="352" height="268" rx="24" fill="#ffffff" stroke="#1a1a1a" stroke-width="26"/>
  <line x1="118" y1="184" x2="300" y2="184" stroke="#1a1a1a" stroke-width="20" stroke-linecap="round"/>
  <line x1="118" y1="240" x2="362" y2="240" stroke="#1a1a1a" stroke-width="12" stroke-linecap="round" stroke-dasharray="30 22"/>
  <line x1="118" y1="292" x2="362" y2="292" stroke="#1a1a1a" stroke-width="12" stroke-linecap="round" stroke-dasharray="2 24"/>
</svg>`;
const browser = await launchChrome();
const page = await browser.newPage();
await page.setViewport({ width: 512, height: 512, deviceScaleFactor: 1 });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await page.screenshot({ path: "icon.png", omitBackground: true });
await browser.close();
