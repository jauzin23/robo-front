import { Client, GatewayIntentBits, REST, Routes, Collection } from 'discord.js';
import { commands } from './commands.js';
import { logger } from '../lib/logger.js';
import { atualizarCanalAoVivo } from './liveChannel.js';
import { EmbedBuilder } from 'discord.js';

let botClient = null;

export async function initBot(db) {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const guildId = process.env.DISCORD_GUILD_ID;

  const client = new Client({ 
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMembers
    ] 
  });

  const commandsCollection = new Collection();
  for (const cmd of commands) {
    commandsCollection.set(cmd.data.name, cmd);
  }

  // Register slash commands
  const rest = new REST({ version: '10' }).setToken(token);

  try {
    logger.debug("Registering slash commands...");
    await rest.put(
      Routes.applicationGuildCommands(clientId, guildId),
      { body: commands.map(c => c.data.toJSON()) },
    );
    logger.info("Slash commands registered successfully");
  } catch (error) {
    logger.error({ error }, "Failed to register slash commands");
  }

  client.on('interactionCreate', async interaction => {
    if (interaction.isAutocomplete()) {
      const command = commandsCollection.get(interaction.commandName);
      if (command && command.autocomplete) {
        try {
          await command.autocomplete(interaction, db);
        } catch (error) {
          logger.error({ error }, "Autocomplete error");
        }
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    // Check permissions
    const isAdmin = interaction.member.roles.cache.has(process.env.DISCORD_ADMIN_ROLE_ID);
    const isCrown = interaction.user.id === process.env.DISCORD_CROWN_ID;

    if (!isAdmin && !isCrown) {
      logger.warn({ user: interaction.user.id, command: interaction.commandName }, "Unauthorized command attempt");
      return interaction.reply({ content: '❌ Não tens permissão para usar comandos administrativos.', ephemeral: true });
    }

    const command = commandsCollection.get(interaction.commandName);
    if (!command) return;

    try {
      logger.info({ user: interaction.user.id, command: interaction.commandName }, "Executing command");
      await command.execute(interaction, db);
    } catch (error) {
      logger.error({ error, user: interaction.user.id, command: interaction.commandName }, "Command execution error");
      await interaction.reply({ content: '❌ Ocorreu um erro ao executar este comando.', ephemeral: true });
    }
  });

  client.once('ready', (readyClient) => {
    botClient = readyClient;
    logger.info({ botUser: readyClient.user.tag }, "Discord bot connected");
    atualizarCanalAoVivo(db, readyClient).catch(err => logger.error({ err }, "Initial live channel update failed"));
  });

  await client.login(token);
  return client;
}

export async function sendAdminAlert(title, description, fields = [], color = 0xFF0000) {
  if (!botClient) return;
  const channelId = process.env.DISCORD_LIVE_CHANNEL_ID;
  if (!channelId) return;

  try {
    const channel = await botClient.channels.fetch(channelId);
    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(description)
      .setColor(color)
      .setTimestamp();

    if (fields.length > 0) {
      embed.addFields(fields);
    }

    await channel.send({ embeds: [embed] });
  } catch (error) {
    logger.error({ error }, "Failed to send admin alert");
  }
}
