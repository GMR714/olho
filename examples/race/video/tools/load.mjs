// Loads the page's classic scripts into this node process so tools share the exact same code.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, "..");

export function loadScripts(names) {
  for (const n of names) {
    const code = readFileSync(join(root, "src", n), "utf8");
    vm.runInThisContext(code, { filename: n });
  }
  return globalThis;
}
