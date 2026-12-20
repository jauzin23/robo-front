# Dashboard VaiVarrer

Aplicação React independente, só de leitura. Usa a mesma origem HTTPS para página e API web. A chave dá acesso à imagem da própria conta durante uma sessão se a transmissão estiver ligada. Quem tiver a chave também consegue entrar. A rotação da chave revoga os tokens existentes.

## Testar localmente

Na raiz, executar `npm ci --prefix vaivarrer-api`, `npm ci --prefix dashboard`, `npm run build --prefix dashboard` e `node dashboard/test.mjs --browser`. O teste usa Edge, PostgreSQL embebido descartável, licenças de teste e uma imagem sintética. Para Chrome, definir BROWSER_CHANNEL=chrome. O modo --postgres é exclusivo da base descartável da integração contínua na porta 55432.

Para testar a captura no Windows, instalar as dependências de vaivarrer-desktop/python/requirements.txt no ambiente do projeto. Nessa pasta definir PYTHONPATH para a pasta python e executar `python tests/dashboard_window.py`. O teste abre duas janelas de cores distintas e valida a imagem em memória. Em pré-produção validar também fullscreen exclusivo, alterações de foco, menus, minimização, fecho, pausa, ecrã preto e desempenho. Rejeitar o lançamento de imagens se conteúdo privado aparecer. A captura exige uma janela de jogo explicitamente selecionada e o executável esperado.

## Publicação

1. Fazer cópia de segurança. Verificar `SELECT id_utilizador,count(*) FROM sessoes WHERE fim_em IS NULL GROUP BY 1 HAVING count(*)>1`. Reconciliar eventuais duplicados antes de migrar. Para volumes existentes, executar `psql -v ON_ERROR_STOP=1 -f docker/dashboard.sql` ligado à base correta. Em volumes novos o Compose executa os dois scripts de inicialização.
2. Em docker/.env definir DASHBOARD_ORIGIN com a origem HTTPS completa sem barra final, e DASHBOARD_IMAGES=false. Usar uma única réplica da API em production. Manter as portas internas protegidas e permitir acesso à API do desktop apenas pelo proxy de confiança que substitui X-Forwarded-For. O acesso direto a 3001 permite falsificar o IP usado nos limites.
3. Na pasta docker executar `docker compose --profile dashboard up -d --build api dashboard`. Configurar DNS e TLS no proxy local para 127.0.0.1:3080. Substituir X-Real-IP pelo IP real do cliente. Verificar a rede do proxy em nginx.conf. Não registar corpos, cookies nem respostas privadas. Verificar que /admin e /cliente não são encaminhados pelo site.
4. Distribuir o desktop recompilado. Em pré-produção ligar DASHBOARD_IMAGES=true e recriar a API. Confirmar com duas contas e dois separadores, expiração, revogação, paragem dos envios, falha de ligação e notificações finais. Verificar memória, carga do pool, latência e tráfego com 10 e 25 espectadores durante uma sessão longa. Só ativar em produção depois de validar a captura.
5. Para desligar imagens definir DASHBOARD_IMAGES=false e recriar a API. Para retirar a página parar o serviço dashboard, remover DASHBOARD_ORIGIN, recriar a API e invalidar os acessos com `DELETE FROM dashboard_tokens`. Preservar os dados de jogo e reverter a aplicação para as imagens anteriores se necessário.

A memória de imagens e os limites são locais à instância. Antes de escalar para várias réplicas é necessário partilhar estes dados ou garantir afinidade e limites globais.
