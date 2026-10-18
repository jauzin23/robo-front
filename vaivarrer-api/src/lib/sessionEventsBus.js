import { EventEmitter } from "node:events";

class SessionEventsBus extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, { res: import('express').Response, userId: string, pingInterval: NodeJS.Timeout }>} */
    this.streams = new Map();
    /** @type {Map<string, { resolve: Function, reject: Function, timer: NodeJS.Timeout, sessionId: string, startTs: number }>} */
    this.pendingScreenshotRequests = new Map();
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

    // Enviar evento inicial de confirmação de ligação com padding para desativar buffer Cloudflare
    try {
      res.write(`data: ${JSON.stringify({ type: "CONNECTED", sessionId, ts: new Date().toISOString() })}\n\n: ${" ".repeat(2048)}\n\n`);
      if (typeof res.flush === "function") res.flush();
      if (res.socket && typeof res.socket.uncork === "function") res.socket.uncork();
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

    for (const [reqId, reqEntry] of this.pendingScreenshotRequests.entries()) {
      if (reqEntry.sessionId === sessionId) {
        clearTimeout(reqEntry.timer);
        this.pendingScreenshotRequests.delete(reqId);
        reqEntry.reject(new Error("Cliente desconectou-se antes de responder"));
      }
    }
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
      entry.res.write(`data: ${payload}\n\n: ${" ".repeat(2048)}\n\n`);
      if (typeof entry.res.flush === "function") {
        entry.res.flush();
      }
      if (entry.res.socket && typeof entry.res.socket.uncork === "function") {
        entry.res.socket.uncork();
      }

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

  /**
   * Regista um pedido de screenshot e aguarda resposta do cliente com timeout.
   * @param {string} requestId
   * @param {string} sessionId
   * @param {number} [timeoutMs]
   * @returns {Promise<object>}
   */
  registerScreenshotRequest(requestId, sessionId, timeoutMs = 25000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingScreenshotRequests.delete(requestId);
        reject(new Error("Timeout: O cliente demorou mais de 25s a responder"));
      }, timeoutMs);

      this.pendingScreenshotRequests.set(requestId, {
        resolve,
        reject,
        timer,
        sessionId,
        startTs: Date.now(),
      });
    });
  }

  /**
   * Resolve um pedido de screenshot pendente entregando os dados do cliente.
   * @param {string} requestId
   * @param {object} data
   * @returns {boolean}
   */
  resolveScreenshotRequest(requestId, data) {
    const entry = this.pendingScreenshotRequests.get(requestId);
    if (!entry) return false;

    clearTimeout(entry.timer);
    this.pendingScreenshotRequests.delete(requestId);

    if (data?.error) {
      entry.reject(new Error(data.error));
      return true;
    }

    const durationMs = Date.now() - entry.startTs;
    entry.resolve({ ...data, duration_ms: durationMs });
    return true;
  }

  /**
   * Cancela explicitamente um pedido de screenshot pendente.
   * @param {string} requestId
   * @param {string} [reason]
   * @returns {boolean}
   */
  cancelScreenshotRequest(requestId, reason = "Pedido cancelado") {
    const entry = this.pendingScreenshotRequests.get(requestId);
    if (!entry) return false;

    clearTimeout(entry.timer);
    this.pendingScreenshotRequests.delete(requestId);
    entry.reject(new Error(reason));
    return true;
  }
}

export const sessionEventsBus = new SessionEventsBus();
