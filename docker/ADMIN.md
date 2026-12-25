# VaiVarrer · atualização do admin e das sessões

A imagem inclui o admin, o Nginx e a API. A base de dados continua em PostgreSQL 16. A migração 031 adiciona índices, funções, vistas e campos de resumo. O arranque executa as migrações em sequência sob bloqueio. Uma API iniciada diretamente fora do Docker requer o mesmo esquema antes do arranque.

## Atualizar uma instalação existente no Debian

Executar na raiz do repositório, com o serviço postgres da instalação em execução. Reservar espaço para o dump, a cópia temporária e a criação dos índices. A verificação usa o utilizador do serviço PostgreSQL e precisa de autorização para criar a base temporária.

```sh
sh docker/verify-session-upgrade.sh
docker compose -f docker/docker-compose.yml up -d --build api
docker compose -f docker/docker-compose.yml logs --tail 60 api
```

O script guarda uma cópia privada em `$HOME/vaivarrer-backups`, restaura-a numa base nova, aplica as migrações, mede uma consulta e compara os resumos já existentes com os eventos disponíveis. O script elimina apenas a base temporária que criou. Se falhar, corrigir a causa antes de avançar. Os ficheiros dos modelos e uploads usam volumes separados e não fazem parte do dump.

Manter `SESSION_RETENTION_ENABLED=false` em `docker/.env` durante a primeira publicação. A manutenção verifica sessões sem atividade e preenche até 25 resumos por minuto. A leitura funciona durante o preenchimento. Os índices podem bloquear escritas durante a migração inicial, por isso convém publicar fora das horas de maior utilização.

Comparar amostras de sessões longas, totais por utilizador e estatísticas diárias antes e depois. Testar no admin a abertura a partir da visão geral, os filtros e o botão de repetir após falha do histórico. Em Definições, verificar memória do processo, dimensão do PostgreSQL, ligações e última manutenção.

## Ativar a limpeza

Após validar a cópia e os totais, definir `SESSION_RETENTION_ENABLED=true` no mesmo ficheiro e recriar a API.

```sh
docker compose -f docker/docker-compose.yml up -d --no-deps --force-recreate api
```

A limpeza preserva o registo da sessão, as ações, o estado, a duração e os totais de erros. Após 720 horas desde o fim, a tarefa compara novamente o resumo e remove até 1 000 eventos por execução, com um máximo de dez sessões por lote. Sessões abertas e contadores inválidos ficam de fora. Uma falha suspende a limpeza nesse processo. Os lotes interrompidos retomam a partir dos registos restantes. O PostgreSQL pode reutilizar espaço sem reduzir imediatamente o tamanho dos ficheiros.

A eliminação manual de uma sessão ou licença pelo administrador é distinta da retenção. Pode remover estatísticas. A limpeza de eventos não elimina os registos de auditoria.

## Recuperar

Desativar a limpeza e recriar a API. Antes de qualquer reversão, guardar uma cópia do estado atual. Antes da primeira purga é possível reutilizar a imagem anterior com as colunas adicionais. Depois de uma purga, a versão anterior calcula valores a partir de eventos já removidos. Restaurar o dump numa base separada e reconciliar os registos posteriores antes de trocar a ligação da API. Não substituir a base em utilização pelo dump antigo.

## Reproduzir os testes

Usar uma base PostgreSQL de teste com permissão para criar esquemas. O teste utiliza um esquema temporário próprio. A carga é opcional e não deve correr em produção.

```sh
npm --prefix admin run check
npm --prefix admin test
npm --prefix admin run build -- --base /admin/
cd vaivarrer-api
VV_TEST_DATABASE_URL="$TEST_DATABASE_URL" VV_LOAD=1 node --test
```

Sem `VV_TEST_DATABASE_URL`, o teste PostgreSQL é ignorado. O ensaio usa 330 sessões, 25 000 eventos na mais longa, verificação de licença a cada 15 segundos e eventos a cada cinco segundos. Mede 20 leituras por rota em cada cenário. A API e o simulador partilham o processo de teste. Os tempos locais não incluem a ligação à internet da instalação.

