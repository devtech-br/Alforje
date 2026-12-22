// O limite de tentativas. Sem ele, um programa testaria milhares de senhas por minuto. A conta
// é por endereço IP e fica na memória: reiniciar a API zera tudo.
import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { AppError } from '../errors/app-error.ts';
import { clientIp } from './client-ip.ts';

const WINDOW_MS = 15 * 60_000;

/** Quantas requisições cada IP pode fazer a cada 15 minutos. */
export type Limits = {
  /** Logins que deram errado. Quem acerta a senha não gasta. */
  loginFailures: number;
  /** Cadastros, pedidos de link e trocas de senha, somados. */
  accountRequests: number;
};

export const DEFAULT_LIMITS: Limits = { loginFailures: 10, accountRequests: 30 };

/** Os limites das rotas de conta. Use antes das rotas. */
export function accountLimits(limits: Limits, clientIpHeader: string) {
  const limit = (max: number, skipSuccessfulRequests = false) =>
    rateLimit({
      windowMs: WINDOW_MS,
      limit: max,
      skipSuccessfulRequests,
      // O ipKeyGenerator junta os IPv6 da mesma rede: uma casa só tem bilhões deles.
      keyGenerator: (req) => ipKeyGenerator(clientIp(req, clientIpHeader)),
      standardHeaders: 'draft-8', // conta na resposta quantas ainda restam
      legacyHeaders: false,
      // A biblioteca avisa no terminal quando chega um X-Forwarded-For. Aqui ele é ignorado.
      validate: { xForwardedForHeader: false },
      handler: (_req, _res, next) => {
        next(
          new AppError(
            429,
            'TOO_MANY_REQUESTS',
            'Foram muitas tentativas. Espere alguns minutos e tente de novo.',
          ),
        );
      },
    });

  const router = Router();
  router.post('/auth/login', limit(limits.loginFailures, true));
  router.post(
    ['/auth/register', '/auth/forgot-password', '/auth/reset-password'],
    limit(limits.accountRequests),
  );
  return router;
}
