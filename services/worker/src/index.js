import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { startWorker } from "./runtime.js";

export { startWorker };

const isMain = process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  startWorker().catch(error => {
    const code = typeof error?.message === "string" &&
      /^[A-Z0-9_]{1,100}$/.test(error.message)
      ? error.message
      : "WORKER_START_FAILED";
    console.error(code);
    process.exitCode = 1;
  });
}
