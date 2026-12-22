import { z } from 'zod';

// O segredo do .env.example é público: num site de verdade, qualquer um entraria como
// administrador. Sem HTTPS (COOKIE_SECURE=false), é o computador do leitor, e pode.
const EXAMPLE_SECRET_PREFIX = 'segredo-de-exemplo';

// O que os comandos do banco (db:seed e db:fill) usam.
const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
});

// A API usa isso e mais um pouco.
const envSchema = databaseEnvSchema
  .extend({
    // 127.0.0.1: só o seu computador acessa. Num container ou na hospedagem, use 0.0.0.0.
    // Vazio não vale: o Node entenderia como "aceite conexões de qualquer lugar".
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    // Assina os tokens de acesso. Curto, alguém conseguiria adivinhar testando.
    JWT_SECRET: z.string().min(32),
    // Só desligue no seu computador, onde o site não usa HTTPS.
    COOKIE_SECURE: z.stringbool({ truthy: ['true'], falsy: ['false'] }).default(true),
    // A pasta das imagens enviadas. Sem "/" no começo, fica dentro de apps/api.
    UPLOAD_DIR: z.string().trim().min(1).default('uploads'),
    // O endereço do site, sem nada depois do domínio. Vai nos links dos e-mails.
    SITE_URL: z
      .url({ protocol: /^https?$/ })
      .default('http://localhost:5173')
      .transform((url) => new URL(url).origin),
    // Só na hospedagem: o cabeçalho em que ela manda o IP de quem acessa. Use um que ela
    // sempre escreve por cima, senão qualquer um inventa o próprio IP e escapa dos limites.
    CLIENT_IP_HEADER: z
      .string()
      .trim()
      .regex(/^[\w-]*$/)
      .default(''),
    // O servidor que manda os e-mails. Vazio desliga o "esqueci a senha".
    SMTP_HOST: z.string().trim().default(''),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  })
  .refine((env) => !env.COOKIE_SECURE || !env.JWT_SECRET.startsWith(EXAMPLE_SECRET_PREFIX), {
    path: ['JWT_SECRET'],
  });

type Source = Record<string, string | undefined>;
export type Env = z.infer<typeof envSchema>;

/**
 * Lê e confere as variáveis de ambiente. Se algo estiver errado, a API nem liga:
 * é melhor descobrir agora do que no meio de um pedido.
 */
export function readEnv(source: Source): Env {
  return read(envSchema, source);
}

/** Só o que é do banco. Assim, criar a cidade de exemplo não exige o segredo do login. */
export function readDatabaseEnv(source: Source): z.infer<typeof databaseEnvSchema> {
  return read(databaseEnvSchema, source);
}

function read<Schema extends z.ZodType>(schema: Schema, source: Source): z.infer<Schema> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  // Mostra só o NOME de cada variável. O valor pode ser um segredo.
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
  throw new Error(
    `Variáveis de ambiente ausentes ou inválidas: ${names.join(', ')}. ` +
      'Confira o seu arquivo .env (o modelo é o .env.example).',
  );
}
