import { EmbedBuilder } from "discord.js";

export function setupDiscordHandlers(client, { db }) {
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    // Security check: Only allow admin role or specific users
    const adminRoleId = process.env.DISCORD_ADMIN_ROLE_ID;
    const isOwner = interaction.user.id === process.env.DISCORD_CROWN_ID;
    const hasRole = adminRoleId && interaction.member.roles.cache.has(adminRoleId);

    if (!isOwner && !hasRole) {
      return interaction.reply({ content: "❌ Não tens permissão para usar este comando.", ephemeral: true });
    }

    const { commandName, options } = interaction;

    try {
      if (commandName === "check") {
        const key = options.getString("key");
        const r = await db.query("SELECT * FROM usuarios WHERE chave = $1", [key]);
        
        if (r.rows.length === 0) return interaction.reply("❌ Licença não encontrada.");
        
        const user = r.rows[0];
        const embed = new EmbedBuilder()
          .setTitle("Detalhes da Licença")
          .addFields(
            { name: "Utilizador", value: user.nome_utilizador || "N/A", inline: true },
            { name: "Tipo", value: user.chave_tipo || "N/A", inline: true },
            { name: "HWID", value: user.hwid || "Não vinculado", inline: false },
            { name: "Expira em", value: user.chave_expira_em ? new Date(user.chave_expira_em).toLocaleString("pt-PT") : "Nunca", inline: true },
            { name: "Criado em", value: new Date(user.criado_em).toLocaleDateString("pt-PT"), inline: true }
          )
          .setColor(0x00ff00);
        
        return interaction.reply({ embeds: [embed] });
      }

      if (commandName === "reset-hwid") {
        const key = options.getString("key");
        const r = await db.query("UPDATE usuarios SET hwid = NULL WHERE chave = $1 RETURNING nome_utilizador", [key]);
        
        if (r.rows.length === 0) return interaction.reply("❌ Licença não encontrada.");
        
        return interaction.reply(`✅ HWID resetado para o utilizador **${r.rows[0].nome_utilizador}**.`);
      }

      if (commandName === "revoke") {
        const key = options.getString("key");
        const r = await db.query("DELETE FROM usuarios WHERE chave = $1 RETURNING nome_utilizador", [key]);
        
        if (r.rows.length === 0) return interaction.reply("❌ Licença não encontrada.");
        
        return interaction.reply(`💀 Licença de **${r.rows[0].nome_utilizador}** foi revogada e o utilizador foi apagado.`);
      }

      if (commandName === "stats") {
        const totalUsers = await db.query("SELECT COUNT(*) FROM usuarios");
        const activeSessions = await db.query("SELECT COUNT(*) FROM sessoes WHERE fim_em IS NULL");
        
        const embed = new EmbedBuilder()
          .setTitle("Estatísticas Globais")
          .addFields(
            { name: "Total de Utilizadores", value: totalUsers.rows[0].count, inline: true },
            { name: "Sessões Ativas", value: activeSessions.rows[0].count, inline: true }
          )
          .setColor(0x3498db);
        
        return interaction.reply({ embeds: [embed] });
      }
    } catch (err) {
      console.error("[DISCORD] Interaction error:", err);
      return interaction.reply("❌ Ocorreu um erro ao processar o comando.");
    }
  });
}
