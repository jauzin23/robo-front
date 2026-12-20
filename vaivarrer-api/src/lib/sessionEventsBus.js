import { EventEmitter } from "node:events";

class SessionEventsBus extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, { res: import('express').Response, userId: string, pingInterval: NodeJS.Timeout, cleanup: () => void }>} */
    this.streams = new Map();
    /** @type {Map<string, { resolve: Function, reject: Function, timer: NodeJS.Timeout, sessionId: string, startTs: number, expiresAt: number }>} */
    this.pendingScreenshotRequests = new Map();
  }

  /**
   * Regista um stream SSE para uma sessão ativa.
   * @param {string} sessionId
   * @param {import('express').Response} res
   * @param {string} [userId]
   */
  registerSessionStream(sessionId, res, userId = "") {
    // Se já existia um stream para esta sessão, encerrar o anterior sem cancelar
    // pedidos em curso nem permitir que o fecho tardio da ligação antiga derrube a nova.
    const previous = this.streams.get(sessionId);
    if (previous) {
      this.unregisterSessionStream(sessionId, previous, { rejectPending: false });
    }

    const entry = { res, userId, pingInterval: null, cleanup: null };

    // Enviar evento inicial de confirmação de ligação com padding para desativar buffer Cloudflare
    try {
      res.write(`data: ${JSON.stringify({ type: "CONNECTED", sessionId, ts: new Date().toISOString() })}\n\n: ${" ".repeat(2048)}\n\n`);
      if (typeof res.flush === "function") res.flush();
      if (res.socket && typeof res.socket.uncork === "function") res.socket.uncork();
    } catch (_) {}

    // Manter a ligação viva com PING a cada 15 segundos (previne timeouts de proxies/firewalls/Nginx)
    entry.pingInterval = setInterval(() => {
      if (this.streams.get(sessionId) !== entry) {
        clearInterval(entry.pingInterval);
        return;
      }
      try {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: "PING", ts: new Date().toISOString() })}\n\n`);
          if (typeof res.flush === "function") res.flush();
          if (res.socket && typeof res.socket.uncork === "function") res.socket.uncork();
        } else {
          this.unregisterSessionStream(sessionId, entry);
        }
      } catch (_) {
        this.unregisterSessionStream(sessionId, entry);
      }
    }, 15_000);
    entry.pingInterval.unref?.();

    entry.cleanup = () => {
      this.unregisterSessionStream(sessionId, entry);
    };

    res.on("close", entry.cleanup);
    res.on("finish", entry.cleanup);
    res.on("error", entry.cleanup);

    this.streams.set(sessionId, entry);
    this.emit("stream:registered", { sessionId, userId });
  }

  /**
   * Remove o stream SSE associado à sessão e liberta recursos.
   * Quando expectedEntry é fornecido, só remove se a ligação ativa ainda for a mesma.
   * @param {string} sessionId
   * @param {object|null} [expectedEntry]
   * @param {{ rejectPending?: boolean }} [options]
   */
  unregisterSessionStream(sessionId, expectedEntry = null, { rejectPending = true } = {}) {
    const entry = this.streams.get(sessionId);
    if (!entry) return;
    if (expectedEntry && entry !== expectedEntry) return;

    clearInterval(entry.pingInterval);
    if (entry.cleanup && typeof entry.res.off === "function") {
      entry.res.off("close", entry.cleanup);
      entry.res.off("finish", entry.cleanup);
      entry.res.off("error", entry.cleanup);
    }

    this.streams.delete(sessionId);
    try {
      if (!entry.res.writableEnded) {
        entry.res.end();
      }
    } catch (_) {}

    this.emit("stream:unregistered", { sessionId });

    if (rejectPending) {
      for (const [reqId, reqEntry] of this.pendingScreenshotRequests.entries()) {
        if (reqEntry.sessionId === sessionId) {
          clearTimeout(reqEntry.timer);
          this.pendingScreenshotRequests.delete(reqId);
          reqEntry.reject(new Error("Cliente desconectou-se antes de responder", { cause: "disconnected" }));
        }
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
          this.unregisterSessionStream(sessionId, entry);
        }, 500);
      }
      return true;
    } catch (err) {
      this.unregisterSessionStream(sessionId, entry);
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
      const startTs = Date.now();
      const timer = setTimeout(() => {
        this.pendingScreenshotRequests.delete(requestId);
        reject(new Error("Prazo da captura esgotado", { cause: "timeout" }));
      }, timeoutMs);

      this.pendingScreenshotRequests.set(requestId, {
        resolve,
        reject,
        timer,
        sessionId,
        startTs,
        expiresAt: startTs + timeoutMs,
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
    if (!entry || Date.now() >= entry.expiresAt) return false;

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
