import { isIP } from 'node:net';
import type { Request } from 'express';

/**
 * O endereço IP de quem fez a requisição.
 *
 * No seu computador, é o da própria conexão. Na hospedagem, a conexão vem de um intermediário
 * (o "proxy"), e o IP da pessoa chega num cabeçalho. Só vale confiar num cabeçalho que o
 * intermediário escreve por cima do que a pessoa mandar: no X-Forwarded-For, qualquer um põe
 * o que quiser no começo. Por isso, quem configura diz o nome, na CLIENT_IP_HEADER.
 */
export function clientIp(req: Request, trustedHeader: string): string {
  const fromHeader = trustedHeader ? (req.get(trustedHeader) ?? '') : '';
  return isIP(fromHeader) ? fromHeader : (req.ip ?? '');
}
