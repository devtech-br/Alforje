import { describe, expect, it } from 'vitest';
import { OrderStatus } from '../generated/prisma/enums.ts';
import { nextStatus, TRANSITIONS, type OrderAction } from './order-transitions.ts';

// A tabela inteira, escrita de novo de propósito: se alguém mudar uma regra sem querer, as
// duas ficam diferentes e o teste falha.
const PERMITIDAS: Record<OrderAction, Partial<Record<OrderStatus, OrderStatus>>> = {
  pay: { CRIADO: 'PAGO' },
  cancelByCustomer: { CRIADO: 'CANCELADO', PAGO: 'CANCELADO' },
  accept: { PAGO: 'ACEITO' },
  reject: { PAGO: 'CANCELADO' },
  startPreparing: { ACEITO: 'EM_PREPARO' },
  markReady: { EM_PREPARO: 'PRONTO' },
  cancelByStore: { ACEITO: 'CANCELADO', EM_PREPARO: 'CANCELADO', PRONTO: 'CANCELADO' },
  pickUp: { PRONTO: 'A_CAMINHO' },
  deliver: { A_CAMINHO: 'ENTREGUE' },
};

// Toda ação contra todo status: 9 x 8 = 72 combinações.
const combinacoes = (Object.keys(TRANSITIONS) as OrderAction[]).flatMap((action) =>
  Object.values(OrderStatus).map((status) => ({ action, status })),
);

describe('nextStatus', () => {
  it.each(combinacoes)('$action com o pedido $status', ({ action, status }) => {
    const esperado = PERMITIDAS[action][status];
    if (esperado) {
      expect(nextStatus(action, status)).toBe(esperado);
    } else {
      expect(() => nextStatus(action, status)).toThrowError(
        expect.objectContaining({ status: 409, code: 'INVALID_STATUS_TRANSITION' }),
      );
    }
  });
});
