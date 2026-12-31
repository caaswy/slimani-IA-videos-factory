import { fileURLToPath } from "node:url";
import path from "node:path";
import { createApiServer } from "./app.js";

export const server = createApiServer();

const port = Number(process.env.PORT || 8080);
const isMain = process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  server.listen(port, "0.0.0.0", () => {
    process.stdout.write(`Slimani API listening on port ${port}\n`);
  });
}
