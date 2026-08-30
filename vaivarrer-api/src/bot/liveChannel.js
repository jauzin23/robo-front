import { EmbedBuilder } from 'discord.js';
import { logger } from '../lib/logger.js';

export async function atualizarCanalAoVivo(db, client) {
  const channelId = process.env.DISCORD_LIVE_CHANNEL_ID;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  
  if (!channel) {
    logger.error({ channelId }, 'Live monitor channel not found');
    return;
  }

  const res = await db.query(`
    SELECT u.nome_utilizador, u.id, u.pais, u.chave_tipo, u.chave_expira_em, u.criado_em, u.chave,
           (CASE WHEN u.chave_expira_em IS NULL OR u.chave_expira_em > now() THEN 'ATIVO' ELSE 'EXPIRADO' END) as estado
    FROM usuarios u
    ORDER BY u.criado_em DESC
  `);

  const users = res.rows;
  
  let content = '';
  
  for (const user of users) {
    const expira = user.chave_expira_em ? new Date(user.chave_expira_em).toLocaleDateString('pt-PT') : 'VITALÍCIO';
    
    content += `**UTILIZADOR:** ${user.nome_utilizador.toUpperCase()}\n`;
    content += `**DISCORD ID:** \`${user.id}\`\n`;
    content += `**TIPO:** \`${user.chave_tipo.toUpperCase()}\`\n`;
    content += `**ESTADO:** \`${user.estado}\`\n`;
    content += `**EXPIRAÇÃO:** \`${expira}\`\n`;
    content += `**CHAVE:** \`${user.chave}\`\n`;
    content += '------------------------------------------\n';
  }

  if (users.length === 0) content = 'SISTEMA: NENHUM UTILIZADOR REGISTADO NO MOMENTO.';

  const embed = new EmbedBuilder()
    .setTitle('LISTA GERAL DE UTILIZADORES - VAIVARRER')
    .setDescription(content.slice(0, 4096)) // Limite do Discord
    .setColor('#000000')
    .setTimestamp()
    .setFooter({ text: 'SISTEMA DE GESTÃO CENTRALIZADA' });

  const messages = await channel.messages.fetch({ limit: 50 });
  const lastBotMessage = messages.find(m => m.author.id === client.user.id);

  if (lastBotMessage) {
    await lastBotMessage.edit({ embeds: [embed] });
  } else {
    await channel.send({ embeds: [embed] });
  }
  logger.debug('Live channel list updated');
}
