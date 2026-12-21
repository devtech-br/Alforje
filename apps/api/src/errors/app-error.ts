export type ErrorDetail = { field: string; message: string };

/**
 * Um erro que a API já espera, como "não encontrado" ou "campo inválido".
 * Quem lança escolhe o status HTTP, o código e a mensagem que o cliente vai receber.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[];

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
