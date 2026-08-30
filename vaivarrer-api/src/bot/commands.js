import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { randomBytes } from 'node:crypto';
import { atualizarCanalAoVivo } from './liveChannel.js';
import { logger } from '../lib/logger.js';

function gerarChave() {
  return randomBytes(24).toString('base64url');
}

function calcularExpiracao(tipo) {
  const now = new Date();
  if (tipo === 'uma_semana') return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (tipo === 'um_mes') return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return null;
}

function slugify(text) {
  return text
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-');
}

export const commands = [
  // 1. Criar Utilizador
  {
    data: new SlashCommandBuilder()
      .setName('criar_utilizador')
      .setDescription('Regista um novo utilizador no sistema')
      .addUserOption(opt => opt.setName('utilizador').setDescription('Utilizador Discord').setRequired(true))
      .addStringOption(opt => opt.setName('tipo_chave').setDescription('Duração do acesso').setRequired(true)
        .addChoices(
          { name: 'Vitalício', value: 'vitalicio' },
          { name: 'Uma Semana', value: 'uma_semana' },
          { name: 'Um Mês', value: 'um_mes' }
        )),
    async execute(interaction, db) {
      const discordUser = interaction.options.getUser('utilizador');
      const nome = discordUser.username;
      const tipo = interaction.options.getString('tipo_chave');
      const adminId = interaction.user.id;
      const chave = gerarChave();
      const expira = calcularExpiracao(tipo);

      try {
        await db.query(
          `INSERT INTO usuarios (id, nome_utilizador, id_criado_por, chave, chave_tipo, chave_expira_em)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [discordUser.id, nome, adminId, chave, tipo, expira]
        );

        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [discordUser.id, adminId, 'CRIAR_UTILIZADOR', JSON.stringify({ nome, tipo })]
        );

        const embedAdmin = new EmbedBuilder()
          .setTitle('SISTEMA: UTILIZADOR REGISTADO')
          .setDescription(`O registo de **${discordUser.tag}** foi concluído.`)
          .addFields({ name: 'CREDENCIAL GERADA', value: `\`${chave}\`` })
          .setColor('#000000');

        await interaction.reply({ embeds: [embedAdmin], ephemeral: true });

        const embedUser = new EmbedBuilder()
          .setTitle('BEM-VINDO AO VAIVARRER')
          .setDescription('A sua credencial de acesso ao foi gerada e configurada com sucesso.')
          .addFields(
            { name: 'CHAVE DE ACESSO', value: `\`\`\`${chave}\`\`\`` },
            { name: 'TIPO DE LICENÇA', value: tipo.toUpperCase(), inline: true },
            { name: 'VALIDADE', value: expira ? expira.toLocaleDateString('pt-PT') : 'VITALÍCIO', inline: true }
          )
          .setColor('#000000')
          .setFooter({ text: 'ESTA CHAVE É PESSOAL E INTRANSMISSÍVEL. A PARTILHA RESULTARÁ EM SUSPENSÃO.' });

        try {
          await discordUser.send({ embeds: [embedUser] });
        } catch (e) {
          logger.warn({ userId: discordUser.id }, 'Could not send DM to user');
        }

        await atualizarCanalAoVivo(db, interaction.client);
      } catch (e) {
        logger.error({ e, user: discordUser.id }, 'Error creating user');
        await interaction.reply({ content: 'ERRO: FALHA NO REGISTO. VERIFIQUE SE O UTILIZADOR JÁ EXISTE NO SISTEMA.', ephemeral: true });
      }
    }
  },

  // 2. Adicionar Admin
  {
    data: new SlashCommandBuilder()
      .setName('adicionar_admin')
      .setDescription('Atribui privilégios administrativos (Apenas Proprietário)')
      .addUserOption(opt => opt.setName('utilizador').setDescription('Utilizador Discord').setRequired(true)),
    async execute(interaction, db) {
      if (interaction.user.id !== process.env.DISCORD_CROWN_ID) {
        return interaction.reply({ content: 'ERRO: ACESSO NEGADO. APENAS O PROPRIETÁRIO PODE EXECUTAR ESTA AÇÃO.', ephemeral: true });
      }

      const discordUser = interaction.options.getUser('utilizador');
      
      try {
        await db.query(`INSERT INTO usuarios_admin (id) VALUES ($1) ON CONFLICT (id) DO UPDATE SET ativo = true`, [discordUser.id]);
        const member = await interaction.guild.members.fetch(discordUser.id);
        await member.roles.add(process.env.DISCORD_ADMIN_ROLE_ID);
        
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [discordUser.id, interaction.user.id, 'ADICIONAR_ADMIN', JSON.stringify({ tag: discordUser.tag })]
        );

        await interaction.reply({ content: `✅ Privilégios administrativos concedidos a **${discordUser.tag}**.`, ephemeral: true });
      } catch (e) {
        logger.error({ e, user: discordUser.id }, 'Error adding admin');
        await interaction.reply({ content: 'ERRO: FALHA AO ATRIBUIR PRIVILÉGIOS.', ephemeral: true });
      }
    }
  },

  // 3. Remover Admin
  {
    data: new SlashCommandBuilder()
      .setName('remover_admin')
      .setDescription('Remove privilégios administrativos (Apenas Proprietário)')
      .addUserOption(opt => opt.setName('utilizador').setDescription('Utilizador Discord').setRequired(true)),
    async execute(interaction, db) {
      if (interaction.user.id !== process.env.DISCORD_CROWN_ID) {
        return interaction.reply({ content: 'ERRO: ACESSO NEGADO. APENAS O PROPRIETÁRIO PODE EXECUTAR ESTA AÇÃO.', ephemeral: true });
      }

      const discordUser = interaction.options.getUser('utilizador');

      try {
        await db.query(`UPDATE usuarios_admin SET ativo = false WHERE id = $1`, [discordUser.id]);
        const member = await interaction.guild.members.fetch(discordUser.id);
        await member.roles.remove(process.env.DISCORD_ADMIN_ROLE_ID);

        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [discordUser.id, interaction.user.id, 'REMOVER_ADMIN', JSON.stringify({ tag: discordUser.tag })]
        );

        await interaction.reply({ content: `✅ Privilégios administrativos removidos de **${discordUser.tag}**.`, ephemeral: true });
      } catch (e) {
        logger.error({ e, user: discordUser.id }, 'Error removing admin');
        await interaction.reply({ content: 'ERRO: FALHA AO REMOVER PRIVILÉGIOS.', ephemeral: true });
      }
    }
  },

  // 4. Listar Admins
  {
    data: new SlashCommandBuilder()
      .setName('listar_admins')
      .setDescription('Lista todos os administradores ativos'),
    async execute(interaction, db) {
      try {
        const res = await db.query(`SELECT id FROM usuarios_admin WHERE ativo = true`);
        if (res.rowCount === 0) return interaction.reply({ content: 'Nenhum administrador registado.', ephemeral: true });
        
        let list = '';
        for (const row of res.rows) {
          try {
            const user = await interaction.client.users.fetch(row.id);
            list += `• **${user.tag}** (ID: \`${row.id}\`)\n`;
          } catch {
            list += `• **Desconhecido** (ID: \`${row.id}\`)\n`;
          }
        }

        const embed = new EmbedBuilder()
          .setTitle('ADMINISTRADORES DO SISTEMA')
          .setDescription(list)
          .setColor('#000000');

        await interaction.reply({ embeds: [embed], ephemeral: true });
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA AO PROCURAR ADMINISTRADORES.', ephemeral: true });
      }
    }
  },

  // 5. Pesquisar Utilizador
  {
    data: new SlashCommandBuilder()
      .setName('pesquisar')
      .setDescription('Pesquisa um utilizador pelo nome ou ID')
      .addStringOption(opt => opt.setName('termo').setDescription('Nome ou ID do utilizador').setRequired(true)),
    async execute(interaction, db) {
      const termo = interaction.options.getString('termo');
      
      try {
        const res = await db.query(
          `SELECT * FROM usuarios WHERE id = $1 OR nome_utilizador ILIKE $2 LIMIT 5`,
          [termo, `%${termo}%`]
        );

        if (res.rowCount === 0) return interaction.reply({ content: 'Nenhum utilizador encontrado.', ephemeral: true });

        const embeds = res.rows.map(user => {
          return new EmbedBuilder()
            .setTitle(`PERFIL: ${user.nome_utilizador.toUpperCase()}`)
            .addFields(
              { name: 'ID DISCORD', value: `\`${user.id}\``, inline: true },
              { name: 'TIPO CHAVE', value: user.chave_tipo.toUpperCase(), inline: true },
              { name: 'PAIS', value: user.pais || 'N/A', inline: true },
              { name: 'ESTADO', value: user.bloqueado ? '🔴 BLOQUEADO' : '🟢 ATIVO', inline: true },
              { name: 'CHAVE ATUAL', value: `\`${user.chave}\`` },
              { name: 'VALIDADE', value: user.chave_expira_em ? new Date(user.chave_expira_em).toLocaleDateString('pt-PT') : 'VITALÍCIO', inline: true }
            )
            .setColor(user.bloqueado ? '#FF0000' : '#000000');
        });

        await interaction.reply({ embeds, ephemeral: true });
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA NA PESQUISA.', ephemeral: true });
      }
    }
  },

  // 6. Bloquear/Desbloquear
  {
    data: new SlashCommandBuilder()
      .setName('estado_utilizador')
      .setDescription('Altera o estado de um utilizador')
      .addStringOption(opt => opt.setName('id').setDescription('ID do utilizador').setRequired(true))
      .addStringOption(opt => opt.setName('estado').setDescription('Novo estado').setRequired(true)
        .addChoices(
          { name: 'Ativar', value: 'ativar' },
          { name: 'Bloquear', value: 'bloquear' }
        )),
    async execute(interaction, db) {
      const id = interaction.options.getString('id');
      const acao = interaction.options.getString('estado');
      const bloqueado = acao === 'bloquear';

      try {
        const res = await db.query(`UPDATE usuarios SET bloqueado = $1 WHERE id = $2`, [bloqueado, id]);
        if (res.rowCount === 0) return interaction.reply({ content: 'Utilizador não encontrado.', ephemeral: true });

        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, interaction.user.id, bloqueado ? 'BLOQUEAR' : 'DESBLOQUEAR', JSON.stringify({ id })]
        );

        await interaction.reply({ content: `✅ Utilizador **${id}** foi ${bloqueado ? 'bloqueado' : 'desbloqueado'} com sucesso.`, ephemeral: true });
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA AO ALTERAR ESTADO.', ephemeral: true });
      }
    }
  },

  // 7. Regenerar Chave
  {
    data: new SlashCommandBuilder()
      .setName('regenerar_chave')
      .setDescription('Gera uma nova chave para o utilizador')
      .addStringOption(opt => opt.setName('id').setDescription('ID do utilizador').setRequired(true)),
    async execute(interaction, db) {
      const id = interaction.options.getString('id');
      const novaChave = gerarChave();

      try {
        const res = await db.query(`UPDATE usuarios SET chave = $1 WHERE id = $2 RETURNING nome_utilizador`, [novaChave, id]);
        if (res.rowCount === 0) return interaction.reply({ content: 'Utilizador não encontrado.', ephemeral: true });

        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, interaction.user.id, 'REGENERAR_CHAVE', JSON.stringify({ id })]
        );

        await interaction.reply({ content: `✅ Nova chave gerada para **${res.rows[0].nome_utilizador}**: \`${novaChave}\``, ephemeral: true });
        
        try {
          const user = await interaction.client.users.fetch(id);
          const embed = new EmbedBuilder()
            .setTitle('SISTEMA: CHAVE REGENERADA')
            .setDescription('A sua chave de acesso foi atualizada por um administrador.')
            .addFields({ name: 'NOVA CHAVE', value: `\`\`\`${novaChave}\`\`\`` })
            .setColor('#000000');
          await user.send({ embeds: [embed] });
        } catch {
          // silent fail
        }
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA AO REGENERAR CHAVE.', ephemeral: true });
      }
    }
  },

  // 8. Estatísticas
  {
    data: new SlashCommandBuilder()
      .setName('estatisticas')
      .setDescription('Mostra estatísticas gerais do sistema'),
    async execute(interaction, db) {
      try {
        const users = await db.query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE bloqueado = false) as ativos FROM usuarios`);
        const sessions = await db.query(`SELECT COUNT(*) as total FROM sessoes_cliente WHERE estado = 'ativa'`);
        const versions = await db.query(`SELECT version FROM sessoes_cliente ORDER BY inicio_em DESC LIMIT 1`);

        const embed = new EmbedBuilder()
          .setTitle('ESTATÍSTICAS DO SISTEMA')
          .addFields(
            { name: 'UTILIZADORES', value: `Total: ${users.rows[0].total}\nAtivos: ${users.rows[0].ativos}`, inline: true },
            { name: 'SESSÕES ATIVAS', value: `${sessions.rows[0].total}`, inline: true },
            { name: 'ÚLTIMA VERSÃO', value: versions.rows[0]?.version || 'N/A', inline: true }
          )
          .setColor('#000000');

        await interaction.reply({ embeds: [embed], ephemeral: true });
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA AO OBTER ESTATÍSTICAS.', ephemeral: true });
      }
    }
  },

  // 9. Limpar Sessões
  {
    data: new SlashCommandBuilder()
      .setName('limpar_sessoes')
      .setDescription('Encerra todas as sessões ativas forçadamente'),
    async execute(interaction, db) {
      try {
        await db.query(`UPDATE sessoes_cliente SET estado = 'concluida', fim_em = NOW() WHERE estado = 'ativa'`);
        await interaction.reply({ content: '✅ Todas as sessões foram encerradas com sucesso.', ephemeral: true });
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA AO LIMPAR SESSÕES.', ephemeral: true });
      }
    }
  },

  // 10. Forçar Sync (Canais)
  {
    data: new SlashCommandBuilder()
      .setName('sync_canais')
      .setDescription('Força a atualização do canal de monitorização'),
    async execute(interaction, db) {
      try {
        await atualizarCanalAoVivo(db, interaction.client);
        await interaction.reply({ content: '✅ Canal de monitorização atualizado.', ephemeral: true });
      } catch (e) {
        await interaction.reply({ content: 'ERRO: FALHA AO SINCRONIZAR CANAIS.', ephemeral: true });
      }
    }
  },

  // 11. Servidor
  {
    data: new SlashCommandBuilder()
      .setName('servidor')
      .setDescription('Gerir servidores GTA')
      .addSubcommand(sub => 
        sub.setName('adicionar')
          .setDescription('Adiciona um novo servidor')
          .addStringOption(opt => opt.setName('nome').setDescription('Nome do servidor').setRequired(true))
      )
      .addSubcommand(sub =>
        sub.setName('reset_hwid')
          .setDescription('Faz reset ao HWID de um utilizador')
          .addStringOption(opt => opt.setName('chave').setDescription('A chave ou ID do utilizador').setRequired(true))
      )
      .addSubcommand(sub =>
        sub.setName('listar')
          .setDescription('Lista todos os servidores')
      ),
    async execute(interaction, db) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'adicionar') {
        const nome = interaction.options.getString('nome');
        const prefix = `${slugify(nome)}-`;
        const logoId = crypto.randomUUID();
        const logoUrl = `https://versions.jauzin23.com/imagens/${logoId}.png`;
        try {
          await db.query(`INSERT INTO gta_servers (name, file_prefix, logo_url) VALUES ($1, $2, $3)`, [nome, prefix, logoUrl]);
          await interaction.reply({ 
            content: `✅ Servidor **${nome}** adicionado!\nPrefixo: \`${prefix}\`\n Logo ID: \`${logoId}\`\n**Instruções:** Faça upload da imagem com o nome \`${logoId}.png\` para o bucket 'imagens'.`, 
            ephemeral: true 
          });
        } catch (e) {
          await interaction.reply({ content: `❌ Erro ao adicionar servidor: ${e.message}`, ephemeral: true });
        }
      } else if (sub === 'reset_hwid') {
        const termo = interaction.options.getString('chave');
        try {
          const res = await db.query(`UPDATE usuarios SET hwid = NULL WHERE chave = $1 OR id = $1 RETURNING nome_utilizador`, [termo]);
          if (res.rowCount === 0) return interaction.reply({ content: 'Utilizador não encontrado.', ephemeral: true });
          
          await db.query(
            `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
             VALUES ($1, $2, $3, $4)`,
            [termo, interaction.user.id, 'RESET_HWID', JSON.stringify({ termo })]
          );

          await interaction.reply({ content: `✅ HWID de **${res.rows[0].nome_utilizador}** foi removido com sucesso.`, ephemeral: true });
        } catch (e) {
          await interaction.reply({ content: `❌ Erro ao fazer reset: ${e.message}`, ephemeral: true });
        }
      } else if (sub === 'listar') {
        const res = await db.query(`SELECT * FROM gta_servers ORDER BY name ASC`);
        if (res.rowCount === 0) return interaction.reply({ content: 'Nenhum servidor registado.', ephemeral: true });
        
        let list = '';
        for (const row of res.rows) {
          list += `• **${row.name}** (Prefixo: \`${row.file_prefix}\`)\n`;
        }
        const embed = new EmbedBuilder().setTitle('SERVIDORES GTA').setDescription(list).setColor('#000000');
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
    }
  },

  // 12. Bot
  {
    data: new SlashCommandBuilder()
      .setName('bot')
      .setDescription('Gerir executáveis do bot')
      .addSubcommand(sub =>
        sub.setName('adicionar')
          .setDescription('Regista uma nova versão do bot (incremento automático)')
          .addStringOption(opt => opt.setName('servidor').setDescription('Servidor').setRequired(true).setAutocomplete(true))
      )
      .addSubcommand(sub =>
        sub.setName('listar')
          .setDescription('Lista executáveis de um servidor')
          .addStringOption(opt => opt.setName('servidor').setDescription('Servidor').setRequired(true).setAutocomplete(true))
      ),
    async autocomplete(interaction, db) {
      const focusedValue = interaction.options.getFocused();
      const res = await db.query(`SELECT id, name FROM gta_servers WHERE name ILIKE $1 LIMIT 25`, [`%${focusedValue}%`]);
      await interaction.respond(
        res.rows.map(row => ({ name: row.name, value: row.id }))
      );
    },
    async execute(interaction, db) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'adicionar') {
        const serverId = interaction.options.getString('servidor');

        try {
          const sRes = await db.query(`SELECT name, file_prefix FROM gta_servers WHERE id = $1`, [serverId]);
          if (sRes.rowCount === 0) return interaction.reply({ content: 'Servidor não encontrado.', ephemeral: true });
          
          const prefix = sRes.rows[0].file_prefix;
          
          // Auto-increment logic
          const latestRes = await db.query(`SELECT version FROM server_bots WHERE server_id = $1 ORDER BY created_at DESC LIMIT 1`, [serverId]);
          let versao = 'v1.0';
          if (latestRes.rowCount > 0) {
            const current = latestRes.rows[0].version; // e.g. "v1.0"
            const num = parseFloat(current.replace('v', '')) || 1.0;
            versao = `v${(num + 1.0).toFixed(1)}`;
          }

          const fileName = `${prefix}${versao}.exe`;
          const url = `https://versions.jauzin23.com/vaivarrer/${fileName}`;

          await db.query(`UPDATE server_bots SET is_latest = FALSE WHERE server_id = $1`, [serverId]);
          await db.query(`INSERT INTO server_bots (server_id, version, download_url, is_latest) VALUES ($1, $2, $3, TRUE)`, [serverId, versao, url]);
          
          await interaction.reply({ 
            content: `✅ Bot **${versao}** registado!\n\n🚀 **Instruções de Upload:**\n1. Faça upload do ficheiro com o nome exato: \`${fileName}\` para a raíz do seu bucket.\n\nLink final: <${url}>`, 
            ephemeral: true 
          });
        } catch (e) {
          await interaction.reply({ content: `❌ Erro ao adicionar bot: ${e.message}`, ephemeral: true });
        }
      } else if (sub === 'listar') {
        const serverId = interaction.options.getString('servidor');
        const res = await db.query(`SELECT * FROM server_bots WHERE server_id = $1 ORDER BY created_at DESC`, [serverId]);
        if (res.rowCount === 0) return interaction.reply({ content: 'Nenhum bot registado para este servidor.', ephemeral: true });

        let list = '';
        for (const row of res.rows) {
          list += `• **${row.version}** | LATEST: ${row.is_latest ? '✅' : '❌'}\nURL: <${row.download_url}>\n`;
        }
        await interaction.reply({ content: list, ephemeral: true });
      }
    }
  },
  // 13. Revogar (Eliminar)
  {
    data: new SlashCommandBuilder()
      .setName('revogar')
      .setDescription('Apaga permanentemente um utilizador e a sua licença')
      .addStringOption(opt => opt.setName('id_ou_chave').setDescription('ID do utilizador ou Chave de licença').setRequired(true)),
    async execute(interaction, db) {
      const termo = interaction.options.getString('id_ou_chave');
      
      try {
        const res = await db.query(
          `DELETE FROM usuarios WHERE id = $1 OR chave = $1 RETURNING id, nome_utilizador`,
          [termo]
        );

        if (res.rowCount === 0) {
          return interaction.reply({ content: '❌ Nenhum utilizador encontrado com esse ID ou Chave.', ephemeral: true });
        }

        const user = res.rows[0];
        
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [user.id, interaction.user.id, 'REVOGAR_UTILIZADOR', JSON.stringify({ id: user.id, nome: user.nome_utilizador })]
        );

        await interaction.reply({ 
          content: `💀 **ACESSO REVOGADO**: O utilizador **${user.nome_utilizador}** (ID: \`${user.id}\`) foi permanentemente removido do sistema.`, 
          ephemeral: true 
        });
      } catch (e) {
        logger.error({ e, term: termo }, 'Error revoking user');
        await interaction.reply({ content: '❌ ERRO: FALHA AO REVOGAR ACESSO.', ephemeral: true });
      }
    }
  }
];
