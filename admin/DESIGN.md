# DESIGN.md — VaiVarrer Admin Console

> Direção de design oficial para o painel administrativo do VaiVarrer.
> Alinhado com shadcn/ui (Neutral/Zinc default) e o sistema antislop.

## Dials de Liveliness (Part 3 Antislop)
- **ENERGY: 1 (Calm)** — Estética sóbria, industrial e confiável. Sem gradientes de neon, floating cards ou decorações de inteligência artificial.
- **RHYTHM: 2 (Structured)** — Hierarquia baseada na prioridade das decisões operacionais do administrador (Incidentes/Alertas -> Métricas de Capacidade -> Monitor de Sessões & Gestão).
- **MOTION: 1 (Functional)** — Transições rápidas e responsivas (100–150ms). Sem animações perpétuas, pulsing dots decorativos ou rotações em loop.

## Design Read
Reading this as: Admin console for gaming fleet and cryptographic licensing management, in an authentic shadcn/ui zinc aesthetic, dial ENERGY 1 / RHYTHM 2 / MOTION 1.

## Paleta & Tokens Semânticos (shadcn Neutral Default)
- **Background / Superfícies**:
  - Dark Mode: Fundo `#09090b` (`oklch(0.145 0 0)`), cartões e menus com borda sutil `zinc-800` (`oklch(0.269 0 0)`).
  - Light Mode: Fundo `#ffffff` (`oklch(1 0 0)`), cartões brancos com borda `zinc-200` (`oklch(0.922 0 0)`).
- **Primária**:
  - Dark Mode: Branco puro `#fafafa` (`oklch(0.985 0 0)`) com texto preto `#09090b`.
  - Light Mode: Preto escuro `#18181b` (`oklch(0.205 0 0)`) com texto branco `#fafafa`.
- **Estados Semânticos (Uso Funcional Exclusivo)**:
  - Operacional / Ativo: `emerald-600` (light) / `emerald-400` (dark).
  - Atenção / HWID / Expirando: `amber-600` (light) / `amber-400` (dark).
  - Erro / Bloqueado: `destructive` (`oklch(0.577 0.245 27.325)`).
- **Dose Cap**: Máximo de 1 acento deliberado por vista. Sem pilhas de badges arco-íris.

## Tipografia & Escala
- **Sans**: Inter / Geist Sans para texto e navegação.
- **Mono**: Geist Mono / JetBrains Mono com números tabulares (`tabular-nums`) para HWID, chaves, durações e métricas.
- **Tamanho Mínimo**: 12px (text-xs) com rácio de contraste mínimo de 4.5:1 (WCAG AA). Fim do texto 10px cinzento ilegível.

## Formas & Bordas (R-11)
- Botões: `rounded-md` (6px) ou `rounded-lg` (8px). Eliminação total de botões pílula `rounded-4xl`.
- Cartões & Diálogos: `rounded-lg` ou `rounded-xl`.
- Inputs: `rounded-md`.

## Ergonomia Mobile & Toque (R-03)
- Alvos de toque com no mínimo 44x44px em viewport mobile.
- Reflow de tabelas largas para cartões modulares compactos em ecrãs `< 768px`.
- Sem scroll horizontal de página inteira.

## Tom de Voz (antislop-copywriting)
- Português de Portugal claro, objetivo, factual e calmo.
- Zero exclamações em toasts e títulos.
- Zero jargão corporativo ou adjetivos de marketing ("revolucionário", "seamless", "poderoso").
- Proibição absoluta do travessão (`—`) em todo o texto de interface.
