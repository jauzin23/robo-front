import { Client, GatewayIntentBits, EmbedBuilder } from "discord.js";
import { setupDiscordHandlers } from "./discord-handlers.js";

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const ADMIN_CHANNEL_ID = process.env.DISCORD_LIVE_CHANNEL_ID;

let client = null;

export async function initDiscordBot(db) {
  if (!DISCORD_TOKEN) return;
  
  client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
  });

  client.on("ready", () => {
    console.log(`[DISCORD] Logged in as ${client.user.tag}`);
    if (db) setupDiscordHandlers(client, { db });
  });

  try {
    await client.login(DISCORD_TOKEN);
  } catch (err) {
    console.error("[DISCORD] Failed to login:", err);
  }
}

export async function sendAdminAlert(title, description, fields = []) {
  if (!client || !ADMIN_CHANNEL_ID) return;

  try {
    const channel = await client.channels.fetch(ADMIN_CHANNEL_ID);
    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(description)
      .setColor(0xff0000) // Red for alerts
      .setTimestamp();

    if (fields.length > 0) {
      embed.addFields(fields);
    }

    await channel.send({ embeds: [embed] });
  } catch (err) {
    console.error("[DISCORD] Failed to send alert:", err);
  }
}

export function getDiscordClient() {
  return client;
}
