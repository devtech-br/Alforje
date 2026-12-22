// O token de acesso é um JWT: um texto com três partes, separadas por pontos.
//   1. o cabeçalho, que diz como ele foi assinado;
//   2. o conteúdo: de quem é, qual o papel e até quando vale;
//   3. a assinatura, que só quem tem o segredo consegue fazer.
// O conteúdo NÃO é secreto (qualquer um lê), mas ninguém consegue mudar sem estragar a
// assinatura. Por isso, nunca coloque nele nada que a pessoa não possa ver.
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { Role } from '../generated/prisma/client.ts';

const ALGORITHM = 'HS256';
// Curto de propósito: um token de acesso não dá para cancelar, só esperar vencer.
const DURATION = '15m';

export type AuthenticatedUser = { id: string; role: Role };

const contentSchema = z.object({ sub: z.uuid(), role: z.enum(Role) });
const toKey = (secret: string) => new TextEncoder().encode(secret);

export function signAccessToken(user: AuthenticatedUser, secret: string): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(DURATION)
    .sign(toKey(secret));
}

/** Diz de quem é o token, ou null se ele for falso, estiver vencido ou incompleto. */
export async function verifyAccessToken(
  token: string,
  secret: string,
): Promise<AuthenticatedUser | null> {
  try {
    const { payload } = await jwtVerify(token, toKey(secret), {
      // Quem escolhe o algoritmo é a API, e não o token: senão, bastaria ele dizer
      // "não tenho assinatura" para ser aceito.
      algorithms: [ALGORITHM],
      requiredClaims: ['exp'],
    });
    const { sub, role } = contentSchema.parse(payload);
    return { id: sub, role };
  } catch {
    return null;
  }
}
