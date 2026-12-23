import {
  createDatabase,
  resolveDefaultDbPath,
  seedDefaultStudioData,
} from "./db/client";
import { createApiHandler } from "./routes/api";
import {
  detectRenderCapabilities,
  formatCapabilitiesSummary,
} from "./services/render-capabilities";

const port = Number(process.env.SYNTHEFRAME_PORT ?? 4317);
const host = process.env.SYNTHEFRAME_HOST ?? "127.0.0.1";
const dbPath = resolveDefaultDbPath();

const db = createDatabase(dbPath);
seedDefaultStudioData(db);

const server = Bun.serve({
  hostname: host,
  port,
  fetch: createApiHandler(db, dbPath),
});

console.log(
  `[SyntheFrame Sidecar] Запущено на http://${server.hostname}:${server.port} (БД: ${dbPath})`
);
console.log(
  `[SyntheFrame Sidecar] Рендер-двигуни: ${formatCapabilitiesSummary(detectRenderCapabilities())}`
);
