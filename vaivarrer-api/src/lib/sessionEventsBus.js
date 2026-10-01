import { EventEmitter } from "node:events";

class SessionEventsBus extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, { res: import('express').Response, userId: string, pingInterval: NodeJS.Timeout }>} */
    this.streams = new Map();
  }

  /**
   * Regista um stream SSE para uma sessão ativa.
   * @param {string} sessionId
   * @param {import('express').Response} res
   * @param {string} [userId]
   */
  registerSessionStream(sessionId, res, userId = "") {
    // Se já existia um stream para esta sessão, encerrar o anterior de forma limpa
    this.unregisterSessionStream(sessionId);

    // Enviar evento inicial de confirmação de ligação
    try {
      res.write(`data: ${JSON.stringify({ type: "CONNECTED", sessionId, ts: new Date().toISOString() })}\n\n`);
    } catch (_) {}

    // Manter a ligação viva com PING a cada 15 segundos (previne timeouts de proxies/firewalls/Nginx)
    const pingInterval = setInterval(() => {
      try {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: "PING", ts: new Date().toISOString() })}\n\n`);
        }
      } catch (_) {
        this.unregisterSessionStream(sessionId);
      }
    }, 15_000);

    const cleanup = () => {
      this.unregisterSessionStream(sessionId);
    };

    res.on("close", cleanup);
    res.on("finish", cleanup);
    res.on("error", cleanup);

    this.streams.set(sessionId, { res, userId, pingInterval });
    this.emit("stream:registered", { sessionId, userId });
  }

  /**
   * Remove o stream SSE associado à sessão e liberta recursos.
   * @param {string} sessionId
   */
  unregisterSessionStream(sessionId) {
    const entry = this.streams.get(sessionId);
    if (!entry) return;

    clearInterval(entry.pingInterval);
    try {
      if (!entry.res.writableEnded) {
        entry.res.end();
      }
    } catch (_) {}

    this.streams.delete(sessionId);
    this.emit("stream:unregistered", { sessionId });
  }

  /**
   * Envia um comando em tempo real para o cliente da sessão indicada.
   * @param {string} sessionId
   * @param {object} command
   * @returns {boolean} true se o comando foi despachado para uma ligação ativa
   */
  dispatchSessionCommand(sessionId, command) {
    const entry = this.streams.get(sessionId);
    if (!entry || entry.res.writableEnded) {
      return false;
    }

    try {
      const payload = JSON.stringify({
        ...command,
        ts: new Date().toISOString(),
      });
      entry.res.write(`data: ${payload}\n\n`);

      // Se for uma paragem administrativa, fechar o stream após a entrega
      if (command.type === "ADMIN_STOP" || command.type === "STOP") {
        setTimeout(() => {
          this.unregisterSessionStream(sessionId);
        }, 500);
      }
      return true;
    } catch (err) {
      this.unregisterSessionStream(sessionId);
      return false;
    }
  }

  /**
   * Verifica se existe um cliente ativamente ligado ao stream desta sessão.
   * @param {string} sessionId
   * @returns {boolean}
   */
  hasActiveSessionStream(sessionId) {
    const entry = this.streams.get(sessionId);
    return Boolean(entry && !entry.res.writableEnded);
  }
}

export const sessionEventsBus = new SessionEventsBus();
