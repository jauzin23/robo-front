# VaiVarrer Desktop

Aplicação desktop do VaiVarrer construída com [Wails v2](https://wails.io/) (backend em Go) e [Next.js](https://nextjs.org/) (frontend em React/TypeScript).

## Desenvolvimento (Live Dev)

Para rodar em modo de desenvolvimento com live reload:

```powershell
wails dev
```

- O frontend Next.js será iniciado automaticamente na porta `3005`.
- A janela desktop do Wails será aberta com hot-reload ativo.
- O servidor de depuração do Wails estará acessível em `http://localhost:34115`.

## Compilação (Build)

Para gerar o executável final de produção:

```powershell
wails build
```

