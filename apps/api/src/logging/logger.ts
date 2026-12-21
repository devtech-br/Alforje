import { pino, type DestinationStream, type Logger } from 'pino';

// Campos que nunca podem aparecer no log. O pino só olha os caminhos listados,
// por isso cada campo entra solto e também dentro de um objeto ("*.password").
// Mais fundo que isso ele não procura: nunca registre um objeto inteiro sem conferir.
const SECRET_FIELDS = [
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'cookie',
];

/** Cria o log da API: uma linha de JSON por acontecimento, fácil de filtrar. */
export function createLogger(level: string, destination?: DestinationStream): Logger {
  const options = {
    level,
    redact: {
      paths: SECRET_FIELDS.flatMap((field) => [field, `*.${field}`]),
      censor: '[oculto]',
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
