import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';

/** Escreve uma linha no log a cada requisição, com um id para seguir o caminho dela. */
export function requestLogger(logger: Logger) {
  return pinoHttp({
    logger,
    // O id é sempre criado aqui, mesmo que o cliente mande um: assim ninguém de fora
    // escolhe o que vai para o log. Ele volta na resposta para ajudar a investigar.
    genReqId: (_req, res) => {
      const id = randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    // Falha nossa (5xx) sai como erro, para dar para filtrar. O resto é informação.
    customLogLevel: (_req, res, erro) => (erro || res.statusCode >= 500 ? 'error' : 'info'),
    // Só o necessário. Os cabeçalhos ficam de fora porque levam o token e o cookie.
    serializers: {
      // O que vem depois do "?" também sai, porque alguém pode mandar um segredo ali.
      req: ({ id, method, url }) => ({ id, method, url: url.split('?')[0] }),
      res: ({ statusCode }) => ({ statusCode }),
    },
  });
}
