import { describe, expect, it } from 'vitest';
import type { OrderStatus, PaymentScenario, PaymentStatus } from '../generated/prisma/enums.ts';
import { effectiveOrder, effectivePayment, effectiveStatus } from './effective-order.ts';

const INICIO = new Date('2027-01-15T12:00:00Z');
/** Tantos segundos depois de o pedido ser criado. */
const at = (seconds: number) => new Date(INICIO.getTime() + seconds * 1000);
const PRAZO = 15 * 60;

const payment = (scenario: PaymentScenario, status: PaymentStatus, seconds = 0) => ({
  scenario,
  status,
  createdAt: at(seconds),
  settledAt: status === 'PENDENTE' ? null : at(seconds),
});
const order = (payments: ReturnType<typeof payment>[] = [], status: OrderStatus = 'CRIADO') => ({
  status,
  cancelReason: null,
  createdAt: INICIO,
  payments,
});

describe('effectivePayment', () => {
  const demorado = payment('DEMORAR', 'PENDENTE');

  it('aprova o "demorar" exatamente aos 10 segundos', () => {
    expect(effectivePayment(demorado, at(9.999)).status).toBe('PENDENTE');
    expect(effectivePayment(demorado, at(10))).toEqual({
      ...demorado,
      status: 'APROVADO',
      settledAt: at(10),
    });
  });

  it('não mexe em um pagamento que já terminou', () => {
    for (const status of ['RECUSADO', 'ERRO', 'ESTORNADO', 'APROVADO'] as const) {
      const pago = payment('DEMORAR', status);
      expect(effectivePayment(pago, at(3600))).toEqual(pago);
    }
  });
});

describe('effectiveOrder', () => {
  it('cancela o pedido sem pagamento exatamente aos 15 minutos', () => {
    expect(effectiveStatus(order(), at(PRAZO - 0.001))).toBe('CRIADO');
    // Quem abre a página uma hora depois vê a hora do prazo, e não a de agora.
    expect(effectiveOrder(order(), at(3600))).toMatchObject({
      status: 'CANCELADO',
      cancelReason: 'pagamento não concluído',
      pendingChange: { from: 'CRIADO', to: 'CANCELADO', at: at(PRAZO) },
    });
    expect(effectiveStatus(order(), at(PRAZO))).toBe('CANCELADO');
  });

  it('cancela também quando todas as tentativas falharam', () => {
    const falhas = [payment('RECUSAR', 'RECUSADO'), payment('ERRO', 'ERRO', 5)];
    expect(effectiveStatus(order(falhas), at(PRAZO))).toBe('CANCELADO');
  });

  it('mostra como pago assim que o "demorar" é aprovado', () => {
    const pedido = order([payment('DEMORAR', 'PENDENTE', 60)]);
    expect(effectiveStatus(pedido, at(69))).toBe('CRIADO');
    expect(effectiveOrder(pedido, at(500))).toMatchObject({
      status: 'PAGO',
      payments: [{ status: 'APROVADO' }],
      pendingChange: { from: 'CRIADO', to: 'PAGO', at: at(70) },
    });
  });

  it('deixa o "demorar" que começou no fim do prazo vencer o prazo', () => {
    const pedido = order([payment('DEMORAR', 'PENDENTE', PRAZO - 1)]);
    expect(effectiveStatus(pedido, at(PRAZO + 5))).toBe('CRIADO');
    expect(effectiveStatus(pedido, at(PRAZO + 9))).toBe('PAGO');
    expect(effectiveStatus(pedido, at(3600))).toBe('PAGO');
  });

  it('não muda um pedido que já saiu de CRIADO', () => {
    for (const status of ['PAGO', 'ACEITO', 'ENTREGUE', 'CANCELADO'] as const) {
      expect(effectiveOrder(order([], status), at(3600))).toMatchObject({
        status,
        cancelReason: null,
        pendingChange: null,
      });
    }
  });
});
