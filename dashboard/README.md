# Dashboard VaiVarrer

Aplicação React independente, só de leitura. Usa a mesma origem HTTPS para página e API web. A chave dá acesso à imagem da própria conta durante uma sessão se a transmissão estiver ligada. Quem tiver a chave também consegue entrar. A rotação da chave revoga os tokens existentes.

## Testar localmente

Na raiz, executar `npm ci --prefix vaivarrer-api`, `npm ci --prefix dashboard`, `npm run build --prefix dashboard` e `node dashboard/test.mjs --browser`. O teste usa Edge, PostgreSQL embebido descartável, licenças de teste e uma imagem sintética. Para Chrome, definir BROWSER_CHANNEL=chrome. O modo --postgres é exclusivo da base descartável da integração contínua na porta 55432.

Para testar a captura no Windows, instalar as dependências de vaivarrer-desktop/python/requirements.txt no ambiente do projeto. Nessa pasta definir PYTHONPATH para a pasta python e executar `python tests/dashboard_window.py`. O teste abre duas janelas de cores distintas e valida a imagem em memória. Em pré-produção validar também fullscreen exclusivo, alterações de foco, menus, minimização, fecho, pausa, ecrã preto e desempenho. Rejeitar o lançamento de imagens se conteúdo privado aparecer. A captura exige uma janela de jogo explicitamente selecionada e o executável esperado.

## Publicação

1. Fazer uma cópia de segurança. A imagem conjunta da API executa a migração no arranque, incluindo em volumes existentes. A conta da base de dados precisa de permissões de migração. Se existirem sessões ativas duplicadas, a migração falha sem as apagar. Verificar com `SELECT id_utilizador,count(*) FROM sessoes WHERE fim_em IS NULL GROUP BY 1 HAVING count(*)>1`.
2. Atualizar a imagem da API e recriar o contentor. Para compilar localmente usar `docker compose up -d --build api` na pasta docker. O perfil dashboard é opcional para uma instalação separada. A imagem conjunta inclui a página e o Nginx. A origem predefinida é `https://vaivarrer.jauzin23.com`. Para outro domínio definir DASHBOARD_ORIGIN com a origem HTTPS completa sem barra final.
3. No túnel, encaminhar apenas `vaivarrer.jauzin23.com` para a porta 3001. A dashboard abre em `/` e o painel de administração em `/admin`. Validar também `/admin/sessoes` após atualizar a página. Os pedidos de dados continuam a exigir autenticação de administrador. Se o domínio antigo tinha regras de acesso, aplicar a mesma proteção a `/admin` e `/admin/*` antes de publicar. Retirar o encaminhamento antigo da porta 3002. Restringir a origem ao túnel de confiança que substitui CF-Connecting-IP. O acesso direto a partir de redes privadas permite falsificar esse cabeçalho.
4. Distribuir o desktop recompilado. A imagem conjunta da v1.2.1 inclui DASHBOARD_IMAGES=true por omissão. Um valor explícito no ambiente do serviço tem precedência. Validar em pré-produção antes de distribuir. Confirmar com duas contas e dois separadores, expiração, revogação, paragem dos envios, falha de ligação e notificações finais. Verificar memória, carga do pool, latência e tráfego com 10 e 25 espectadores durante uma sessão longa. Só ativar em produção depois de validar a captura.
5. Para desligar imagens definir DASHBOARD_IMAGES=false e recriar a API. Para retirar a página repor a imagem anterior da API e invalidar os acessos com `DELETE FROM dashboard_tokens`. Preservar os dados de jogo e reverter a aplicação para as imagens anteriores se necessário.

A memória de imagens e os limites são locais à instância. Antes de escalar para várias réplicas é necessário partilhar estes dados ou garantir afinidade e limites globais.
