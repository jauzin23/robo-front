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
    botClient = client;
    return client;
  } catch (err) {
    logger.error({ err }, "Falha ao autenticar bot Discord");
    return null;
  }
}

async function mirrorToDmChannel({
  embed,
  imageBuffer,
  targetDiscordId,
  userName,
  deliverySuccess,
  deliveryError,
}) {
  const channelId = process.env.DISCORD_DMS_CHANNEL_ID?.trim();
  if (!botClient || !channelId) return;

  try {
    const channel = await botClient.channels.fetch(channelId).catch((err) => {
      logger.warn({ channelId, err: err.message }, "Falha ao aceder ao canal de espelho de DMs");
      return null;
    });
    if (!channel || !channel.isTextBased()) return;

    const mirrorEmbed = EmbedBuilder.from(embed);

    const userMention = targetDiscordId ? `<@${targetDiscordId}> (${targetDiscordId})` : "Não associado";
    const userDisplay = userName ? `${userName} • ${userMention}` : userMention;

    let statusText = "Entregue ao utilizador";
    if (!targetDiscordId) {
      statusText = "Sem Discord ID associado";
    } else if (!deliverySuccess) {
      statusText = deliveryError ? `Falha: ${deliveryError}` : "Falha na entrega";
    }

    mirrorEmbed.addFields(
      { name: "Destinatário", value: userDisplay, inline: true },
      { name: "Estado DM", value: statusText, inline: true },
    );

    const files = [];
    if (imageBuffer && imageBuffer.length > 0) {
      files.push(new AttachmentBuilder(imageBuffer, { name: "screenshot.jpg" }));
      mirrorEmbed.setImage("attachment://screenshot.jpg");
    }

    await channel.send({ embeds: [mirrorEmbed], files });
  } catch (err) {
    logger.warn({ err: err.message }, "Falha ao enviar espelho de DM para o canal configurado");
  }
}

export async function sendLicenseKeyDM(discordId, { chave, nome, tipo, expiraEm }) {
  if (!botClient) {
    logger.warn({ discordId }, "Bot Discord não inicializado ao tentar enviar chave");
    return { success: false, error: "Bot Discord inativo ou DISCORD_TOKEN não configurado" };
  }

  const cleanDiscordId = discordId ? String(discordId).trim() : null;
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

  if (!cleanDiscordId) {
    await mirrorToDmChannel({
      embed,
      targetDiscordId: null,
      userName: nome,
      deliverySuccess: false,
      deliveryError: "Discord ID não fornecido",
    });
    return { success: false, error: "Discord ID não fornecido" };
  }

  let deliverySuccess = false;
  let deliveryError = null;
  let errorCode = null;

  try {
    const user = await botClient.users.fetch(cleanDiscordId).catch((err) => {
      logger.warn({ discordId: cleanDiscordId, err: err.message }, "Utilizador do Discord não encontrado pelo ID");
      return null;
    });

    if (!user) {
      deliveryError = "Utilizador do Discord não encontrado";
    } else {
      await user.send({ embeds: [embed] });
      deliverySuccess = true;
      logger.info({ discordId: cleanDiscordId, nome }, "DM com chave de acesso enviada com sucesso");
    }
  } catch (err) {
    let friendlyError = err.message;
    if (err.code === 50007) {
      friendlyError = "O utilizador tem mensagens diretas bloqueadas ou não partilha servidor com o bot";
    }
    logger.warn({ discordId: cleanDiscordId, code: err.code, err: err.message }, "Falha ao enviar DM com chave de acesso");
    deliveryError = friendlyError;
    errorCode = err.code;
  }

  await mirrorToDmChannel({
    embed,
    targetDiscordId: cleanDiscordId,
    userName: nome,
    deliverySuccess,
    deliveryError,
  });

  if (deliverySuccess) {
    return { success: true };
  }
  return { success: false, error: deliveryError || "Falha ao enviar DM", code: errorCode };
}

export async function sendSessionCompletionDM(discordId, {
  servidor,
  actionsDone,
  remaining,
  durationSec,
  imageBuffer,
  userName,
  status = "concluida",
  reason = "",
}) {
  if (!botClient) {
    logger.warn({ discordId }, "Bot Discord não inicializado ao tentar enviar conclusão de sessão");
    return false;
  }

  const isStuckOrError = status === "preso" || status === "erro" || Boolean(reason && status !== "concluida");
  const cleanDiscordId = discordId ? String(discordId).trim() : null;
  const durMin = Math.floor((durationSec || 0) / 60);
  const durSec = (durationSec || 0) % 60;
  const durStr = `${durMin}m ${durSec}s`;

  const title = isStuckOrError ? "⚠️ Sessão Interrompida (Inatividade / Bloqueado)" : "Sessão Concluída";
  const desc = isStuckOrError
    ? `A sessão no servidor **${servidor || "FiveM"}** foi interrompida: ${reason || "Possivelmente fora da área de jogo ou sem alvos visíveis."}`
    : `A sessão no servidor **${servidor || "FiveM"}** foi terminada por meta atingida.`;

  const embed = new EmbedBuilder()
    .setTitle(title)
    .setDescription(desc)
    .addFields(
      { name: "Ações Realizadas", value: String(actionsDone ?? 0), inline: true },
      { name: "Ações Restantes", value: String(remaining ?? 0), inline: true },
      { name: "Duração Total", value: durStr, inline: true },
    )
    .setColor(isStuckOrError ? 0xffa500 : 0x2b2d31)
    .setTimestamp();

  if (imageBuffer && imageBuffer.length > 0) {
    embed.setImage("attachment://screenshot.jpg");
  }

  if (!cleanDiscordId) {
    await mirrorToDmChannel({
      embed,
      imageBuffer,
      targetDiscordId: null,
      userName,
      deliverySuccess: false,
      deliveryError: "Utilizador sem Discord ID configurado",
    });
    return false;
  }

  let deliverySuccess = false;
  let deliveryError = null;

  try {
    const user = await botClient.users.fetch(cleanDiscordId).catch((err) => {
      logger.warn({ discordId: cleanDiscordId, err: err.message }, "Utilizador do Discord não encontrado pelo ID para DM de conclusão");
      return null;
    });

    if (!user) {
      deliveryError = "Utilizador do Discord não encontrado";
    } else {
      const files = [];
      if (imageBuffer && imageBuffer.length > 0) {
        files.push(new AttachmentBuilder(imageBuffer, { name: "screenshot.jpg" }));
      }
      await user.send({ embeds: [embed], files });
      deliverySuccess = true;
      logger.info(
        { discordId: cleanDiscordId, servidor, hasImage: Boolean(imageBuffer && imageBuffer.length > 0) },
        "Notificação Discord de conclusão de sessão enviada com sucesso",
      );
    }
  } catch (err) {
    let friendlyError = err.message;
    if (err.code === 50007) {
      friendlyError = "O utilizador tem mensagens diretas bloqueadas ou não partilha servidor com o bot Discord";
    }
    logger.warn({ discordId: cleanDiscordId, code: err.code, err: friendlyError }, "Falha ao enviar DM de conclusão de sessão");
    deliveryError = friendlyError;
  }

  await mirrorToDmChannel({
    embed,
    imageBuffer,
    targetDiscordId: cleanDiscordId,
    userName,
    deliverySuccess,
    deliveryError,
  });

  return deliverySuccess;
}

export async function sendAdminAlert(title, description, fields = [], color = 0x2b2d31) {
  logger.info({ title, description, fields }, "Alerta administrativo recebido");
}
