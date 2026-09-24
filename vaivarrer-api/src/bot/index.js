import { Client, GatewayIntentBits, AttachmentBuilder, EmbedBuilder } from "discord.js";
import { logger } from "../lib/logger.js";

let botClient = null;

export async function initBot() {
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    logger.info("DISCORD_TOKEN nao configurado. Bot Discord inativo.");
    return null;
  }

  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  client.once("ready", (readyClient) => {
    botClient = readyClient;
    logger.info({ botUser: readyClient.user.tag }, "Bot Discord operacional");
  });

  try {
    await client.login(token);
    return client;
  } catch (err) {
    logger.error({ err }, "Falha ao autenticar bot Discord");
    return null;
  }
}

export async function sendLicenseKeyDM(discordId, { chave, nome, tipo, expiraEm }) {
  if (!botClient || !discordId) return false;
  try {
    const user = await botClient.users.fetch(String(discordId).trim());
    if (!user) return false;

    const embed = new EmbedBuilder()
      .setTitle("Chave de Acesso VaiVarrer")
      .setDescription(`Utilizador: ${nome || "Cliente"}\nChave de Ativação:\n\`\`\`${chave}\`\`\``)
      .addFields(
        { name: "Plano", value: tipo || "vitalicio", inline: true },
        {
          name: "Validade",
          value: expiraEm ? new Date(expiraEm).toLocaleDateString("pt-PT") : "Vitalício",
          inline: true,
        },
      )
      .setColor(0x2b2d31)
      .setTimestamp();

    await user.send({ embeds: [embed] });
    return true;
  } catch (err) {
    logger.warn({ discordId, err: err.message }, "Falha ao enviar DM com chave de acesso");
    return false;
  }
}

export async function sendSessionCompletionDM(discordId, {
  servidor,
  actionsDone,
  remaining,
  durationSec,
  exitAction,
  imageBuffer,
}) {
  if (!botClient || !discordId) return false;
  try {
    const user = await botClient.users.fetch(String(discordId).trim());
    if (!user) return false;

    const files = [];
    const durMin = Math.floor((durationSec || 0) / 60);
    const durSec = (durationSec || 0) % 60;
    const durStr = `${durMin}m ${durSec}s`;

    const embed = new EmbedBuilder()
      .setTitle("Sessão Concluída")
      .setDescription(`A sessão no servidor ${servidor || "FiveM"} foi terminada por meta atingida.`)
      .addFields(
        { name: "Ações Realizadas", value: String(actionsDone ?? 0), inline: true },
        { name: "Ações Restantes", value: String(remaining ?? 0), inline: true },
        { name: "Duração Total", value: durStr, inline: true },
        { name: "Ação de Saída", value: exitAction || "Paragem do Agente", inline: false },
      )
      .setColor(0x2b2d31)
      .setTimestamp();

    if (imageBuffer && imageBuffer.length > 0) {
      const attachment = new AttachmentBuilder(imageBuffer, { name: "screenshot.jpg" });
      files.push(attachment);
      embed.setImage("attachment://screenshot.jpg");
    }

    await user.send({ embeds: [embed], files });
    return true;
  } catch (err) {
    logger.warn({ discordId, err: err.message }, "Falha ao enviar DM de conclusao de sessao");
    return false;
  }
}

export async function sendAdminAlert(title, description, fields = [], color = 0x2b2d31) {
  // Mantido para compatibilidade retroativa; registo direto em incidentes_seguranca substitui este alerta
  logger.info({ title, description, fields }, "Alerta administrativo recebido");
}
