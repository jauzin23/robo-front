function requireEnv(name) {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

function requireMinLength(name, min) {
  const val = requireEnv(name);
  if (val.length < min) throw new Error(`Env var ${name} must be at least ${min} chars`);
  return val;
}

export function getEnv() {
  const NODE_ENV = process.env.NODE_ENV || "development";
  if (!["development", "test", "production"].includes(NODE_ENV)) {
    throw new Error(`Invalid NODE_ENV: ${NODE_ENV}`);
  }

  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;
  if (isNaN(PORT) || PORT <= 0) throw new Error("PORT must be a positive integer");

  return {
    NODE_ENV,
    PORT,
    DATABASE_URL: requireEnv("DATABASE_URL"),
    JWT_ISSUER:   process.env.JWT_ISSUER   || "vaivarrer",
    JWT_AUDIENCE: process.env.JWT_AUDIENCE || "vaivarrer",
    JWT_SECRET:     requireMinLength("JWT_SECRET",     32),
    REFRESH_SECRET: requireMinLength("REFRESH_SECRET", 32),

    // Discord Configuration
    DISCORD_TOKEN:          process.env.DISCORD_TOKEN || "",
    DISCORD_CLIENT_ID:      process.env.DISCORD_CLIENT_ID || "",
    DISCORD_GUILD_ID:       process.env.DISCORD_GUILD_ID || "",
    DISCORD_CROWN_ID:       process.env.DISCORD_CROWN_ID || "",
    DISCORD_ADMIN_ROLE_ID:  process.env.DISCORD_ADMIN_ROLE_ID || "",
    DISCORD_LIVE_CHANNEL_ID: process.env.DISCORD_LIVE_CHANNEL_ID || "",
    DISCORD_DMS_CHANNEL_ID:  process.env.DISCORD_DMS_CHANNEL_ID || "",

    // GitHub (para proxy de updates)
    GITHUB_PAT:   process.env.GITHUB_PAT   ?? "",
    GITHUB_OWNER: process.env.GITHUB_OWNER ?? "jauzin23",
    GITHUB_REPO:  process.env.GITHUB_REPO  ?? "robo-front",
  };
}
