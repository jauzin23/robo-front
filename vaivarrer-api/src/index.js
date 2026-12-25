import { startSessionMaintenance } from "./lib/sessionMaintenance.js";
import "dotenv/config";
import { buildServer } from "./server.js";
import { getEnv } from "./env.js";
import { initBot } from "./bot/index.js";
import { logger } from "./lib/logger.js";

async function start() {
  try {
    const env = getEnv();
    const { app, db } = buildServer();
    
    startSessionMaintenance(db);
    // Initialize Discord Bot
    await initBot(db);

    app.listen(env.PORT, "0.0.0.0", () => {
      logger.info({ port: env.PORT, env: env.NODE_ENV }, "API Server started");
    });
  } catch (err) {
    logger.error({ err }, "Failed to start server");
    process.exit(1);
  }
}

start();
