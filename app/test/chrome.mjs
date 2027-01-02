import { join } from "node:path";

export const chromePath = process.env.CHROME || (
  process.platform === "win32" ? join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe") :
  process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome"
);
