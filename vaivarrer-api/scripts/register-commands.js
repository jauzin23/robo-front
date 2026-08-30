import { REST, Routes, SlashCommandBuilder } from "discord.js";
import "dotenv/config";

const commands = [
  new SlashCommandBuilder()
    .setName("check")
    .setDescription("Verifica os detalhes de uma licença/usuário")
    .addStringOption(option => 
      option.setName("key").setDescription("A chave de licença").setRequired(true)),
  
  new SlashCommandBuilder()
    .setName("reset-hwid")
    .setDescription("Desvincula o HWID de uma licença")
    .addStringOption(option => 
      option.setName("key").setDescription("A chave de licença").setRequired(true)),

  new SlashCommandBuilder()
    .setName("revoke")
    .setDescription("Apaga permanentemente uma licença/usuário")
    .addStringOption(option => 
      option.setName("key").setDescription("A chave de licença").setRequired(true)),

  new SlashCommandBuilder()
    .setName("stats")
    .setDescription("Mostra estatísticas globais do sistema"),
].map(command => command.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    console.log("Started refreshing application (/) commands.");

    await rest.put(
      Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID, process.env.DISCORD_GUILD_ID),
      { body: commands },
    );

    console.log("Successfully reloaded application (/) commands.");
  } catch (error) {
    console.error(error);
  }
})();
