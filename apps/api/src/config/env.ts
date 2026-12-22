import { z } from 'zod';

// O segredo do .env.example é público: num site de verdade, qualquer um entraria como
// administrador. Sem HTTPS (COOKIE_SECURE=false), é o computador do leitor, e pode.
const EXAMPLE_SECRET_PREFIX = 'segredo-de-exemplo';

const envSchema = z
  .object({
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
    // 127.0.0.1: só o seu computador acessa. Num container ou na hospedagem, use 0.0.0.0.
    // Vazio não vale: o Node entenderia como "aceite conexões de qualquer lugar".
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    // Assina os tokens de acesso. Curto, alguém conseguiria adivinhar testando.
    JWT_SECRET: z.string().min(32),
    // Só desligue no seu computador, onde o site não usa HTTPS.
    COOKIE_SECURE: z.stringbool({ truthy: ['true'], falsy: ['false'] }).default(true),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  })
  .refine((env) => !env.COOKIE_SECURE || !env.JWT_SECRET.startsWith(EXAMPLE_SECRET_PREFIX), {
    path: ['JWT_SECRET'],
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Lê e confere as variáveis de ambiente. Se algo estiver errado, a API nem liga:
 * é melhor descobrir agora do que no meio de um pedido.
 */
export function readEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  // Mostra só o NOME de cada variável. O valor pode ser um segredo.
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
  throw new Error(
    `Variáveis de ambiente ausentes ou inválidas: ${names.join(', ')}. ` +
      'Confira o seu arquivo .env (o modelo é o .env.example).',
  );
}
