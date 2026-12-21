import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from './app-error.ts';

/** Roda quando nenhuma rota atendeu a requisição. */
export const notFoundHandler: RequestHandler = () => {
  throw new AppError(404, 'NOT_FOUND', 'Rota não encontrada.');
};

/**
 * Todo erro da API termina aqui e sai no mesmo formato:
 * { "error": { "code", "message", "details" } }
 *
 * O Express reconhece um tratador de erros pelos QUATRO parâmetros. Por isso o "next"
 * continua na lista.
 */
export const errorHandler: ErrorRequestHandler = (erro, _req, res, next) => {
  // A resposta já começou a ser enviada: não dá mais para trocar o status.
  // O Express encerra a conexão.
  if (res.headersSent) {
    next(erro);
    return;
  }

  const { status, code, message, details } = toAppError(erro);
  // O registro da requisição no log (pino-http) usa este campo para mostrar a causa.
  if (status >= 500) res.err = erro;
  res.status(status).json({ error: { code, message, details } });
};

function toAppError(erro: unknown): AppError {
  if (erro instanceof AppError) return erro;

  // Erros que o próprio Express cria antes de chegar à rota, como um JSON quebrado.
  const { type, status } = (erro ?? {}) as { type?: unknown; status?: unknown };
  if (type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'O corpo da requisição não é um JSON válido.');
  }
  if (type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'O corpo da requisição é grande demais.');
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError(status, 'BAD_REQUEST', 'A requisição é inválida.');
  }

  // Qualquer outro erro é uma falha nossa. O cliente recebe uma mensagem genérica, porque
  // o texto original pode revelar detalhes do sistema. A causa fica só no log.
  return new AppError(500, 'INTERNAL_ERROR', 'Algo deu errado do nosso lado. Tente de novo.');
}
