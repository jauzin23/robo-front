# VaiVarrer

Monorepo do VaiVarrer, um assistente desktop de automação para tarefas de serviço comunitário em servidores de FiveM RP. O sistema combina deteção de alvos por visão computacional, emulação de periféricos sem dependência de drivers externos, distribuição de modelos encriptados diretamente em memória e um ecossistema com API de licenciamento e painel administrativo.

## Estrutura do Monorepo

O repositório organiza-se nos seguintes módulos:

* `vaivarrer-desktop`: aplicação cliente para Windows desenvolvida com Wails v3 (Go) e interface web em Next.js (React 19). Aloja também o motor de automação em Python (`vaivarrer-bot.exe`).
* `vaivarrer-api`: servidor REST em Node.js (Express 5 e PostgreSQL) para autenticação de clientes, gestão de licenças, validação de hardware (HWID), telemetria de sessões e distribuição de atualizações.
* `admin`: painel web administrativo construído com Next.js 15, Tailwind CSS e Radix UI para gestão de chaves de licença, servidores e auditoria de ações.
* `ai-trainer`: scripts Python para recolha de imagens, anotação e treino de redes neurais YOLO (YOLOv8 e YOLO11), com exportação para o formato ONNX.
* `docker`: ficheiros de orquestração para execução da base de dados PostgreSQL 16 e da API através de Docker Compose.
* `scripts`: rotinas em Node.js e Python para automação de compilação, sincronização de versões e geração do instalador executável para Windows.

## Arquitetura e Funcionamento

### Visão Computacional e Deteção de Alvos
O motor em Python (`vaivarrer-desktop/python/main.py`) opera em circuito fechado:
* Inferência via ONNX Runtime: suporta execução em CPU com extensões AVX2 ou em GPU através de DirectML. Processa fotogramas capturados do jogo a 640x640 pixéis.
* Filtros geométricos e espaciais: aplica limiares de confiança, supressão de não-máximos (NMS), corte de linha de horizonte e limites de área e proporção para descartar ruído visual, reflexos ou luzes distantes.
* Reconhecimento ótico de caracteres (OCR): integra RapidOCR para ler contadores de tarefas e metas de serviço comunitário diretamente do ecrã do jogo.
* Emulação de controlos via SendInput: ajusta a rotação de câmara e deslocamento através das funções nativas do Win32 SendInput, sem recurso a drivers externos ou ganchos no processo do jogo.

### Segurança e Licenciamento
* Desencriptação estrita em memória: os modelos neurais (.onnx) são descarregados encriptados via AES-256-GCM a partir da API e desencriptados diretamente em memória RAM. Os ficheiros de pesos nunca são persistidos no disco do utilizador.
* Vinculação por HWID: no primeiro arranque, a chave de licença é associada ao identificador único de hardware da máquina. Acessos com identificadores divergentes bloqueiam o pedido e registam um incidente de segurança.
* Sinal de presença (Heartbeat): o cliente transmite sinais periódicos de atividade a cada 60 segundos para manter a sessão válida na API.

### Controlo de Sessão no Cliente Desktop
* Paragem de emergência: atalho de teclado global (tecla Q por defeito, configurável) para cancelamento imediato das ações do assistente.
* Pausa com congelamento de tempo: transição de estado ao perder o foco da janela do jogo ou por ação do utilizador, pausando temporizadores e ações em curso.
* Feedback acústico: alertas sonoros e eventos de interface acionados ao atingir a meta estipulada de recolhas.

## Pré-requisitos

Para compilar e executar o projeto em ambiente local:

* Windows 10 ou Windows 11 (64-bit)
* Node.js 20 ou superior com npm
* Go 1.23 ou superior (Go 1.25 recomendado)
* Python 3.11 com dependências instaladas (`pip install -r vaivarrer-desktop/python/requirements.txt`)
* Inno Setup 6 (necessário apenas para a geração do instalador final)
* Docker e Docker Compose (para orquestração local da base de dados e API)

## Instalação e Desenvolvimento Local

### 1. Clonar o repositório
```powershell
git clone https://github.com/jauzin23/robo-front.git
cd robo-front
```

### 2. Infraestrutura e Base de Dados
Crie o ficheiro de variáveis de ambiente da API a partir do modelo existente:

```powershell
Copy-Item docker\.env.example docker\.env
```

Ajuste as definições de base de dados e segredos de JWT no ficheiro `docker/.env`.

Inicie a base de dados PostgreSQL e a API com Docker Compose:

```powershell
docker compose -f docker/docker-compose.yml up -d
```

O esquema relacional é criado automaticamente através do ficheiro `docker/init.sql`.

### 3. Painel Administrativo
Para executar o painel de administração em modo de desenvolvimento:

```powershell
cd admin
npm install
npm run dev
```

A interface fica acessível no endereço `http://localhost:3002`.

### 4. Aplicação Desktop
Para iniciar o frontend da aplicação desktop com recarregamento em tempo real:

```powershell
npm run dev:frontend
```

Para iniciar o cliente desktop através do Wails v3:

```powershell
npm run dev:desktop
```

## Compilação e Distribuição

O monorepo disponibiliza rotinas para compilar todos os módulos e gerar o instalador executável para Windows.

### Compilação completa
O comando principal executa todas as etapas de compilação em cadeia:

```powershell
npm run build:all
```

Etapas do processo (`scripts/build-all.js`):
1. Compilação do motor Python com PyInstaller ou Nuitka para `vaivarrer-desktop/backend/bot/bin/vaivarrer-bot/vaivarrer-bot.exe`.
2. Sincronização automática das versões entre `package.json`, `wails.json` e `build/config.yml`.
3. Exportação estática do frontend Next.js para a pasta `vaivarrer-desktop/frontend/out`.
4. Geração de ícones e compilação do recurso binário Windows (`.syso`).
5. Compilação do mini-updater `vaivarrer-updater.exe`.
6. Compilação do executável principal `vaivarrer.exe` em Go via Wails v3.
7. Construção do instalador final com Inno Setup em `vaivarrer-desktop/installer/Output/VaiVarrer-Setup-{versao}.exe`.

### Comandos de compilação individual
* Compilar o motor de automação em Python:
  ```powershell
  npm run build:bot
  ```
* Compilar a aplicação desktop e o frontend:
  ```powershell
  npm run build:desktop
  ```
* Empacotar o instalador executável:
  ```powershell
  npm run build:installer
  ```
* Limpar artefactos de compilação:
  ```powershell
  npm run clean
  ```

## Variáveis de Ambiente

As principais variáveis de configuração dos serviços backend residem no ficheiro `docker/.env`:

| Variável | Descrição | Exemplo |
| :--- | :--- | :--- |
| `DATABASE_URL` | URL de ligação à base de dados PostgreSQL | `postgresql://vaivarrer:senha@postgres:5432/vaivarrer` |
| `API_PORT` | Porta de escuta da API REST | `3001` |
| `ADMIN_PORT` | Porta do painel de administração | `3002` |
| `API_BASE_URL` | URL público utilizado pelo cliente desktop | `https://vaivarrer.jauzin23.com` |
| `JWT_SECRET` | Chave para assinatura de access tokens JWT | Texto aleatório de pelo menos 32 caracteres |
| `REFRESH_SECRET` | Chave para assinatura de refresh tokens JWT | Texto aleatório de pelo menos 32 caracteres |
| `CORS_ORIGINS` | Origens autorizadas a efetuar pedidos à API | `https://vaivarrer.jauzin23.com,http://localhost:*` |
| `DISCORD_TOKEN` | Token do bot de Discord para gestão de licenças | Token fornecido pelo Discord Developer Portal |
| `GITHUB_PAT` | Personal Access Token para distribuição de versões | Token com permissão de leitura nos releases |
| `MODELS_DIR` | Diretório no servidor para armazenamento de modelos | `/data/models` |
| `UPLOADS_DIR` | Diretório no servidor para armazenamento de imagens | `/data/uploads` |

## Treino de Modelos Neurais (ai-trainer)

O módulo `ai-trainer` contém as rotinas para adaptação do assistente a novos servidores de FiveM:

1. Extração de fotogramas: ferramentas em `ai-trainer/extrair imagem/` dividem vídeos de jogo em imagens para anotação.
2. Treino Supervisionado: `ai_train.py` executa o treino de redes YOLOv8 ou YOLO11 com a biblioteca Ultralytics.
3. Exportação para ONNX: `export_onnx.py` converte os pesos treinados (.pt) no formato ONNX com resolução de entrada fixa em 640x640, permitindo execução rápida e com baixo consumo de memória no cliente final.
