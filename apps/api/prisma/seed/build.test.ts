import { compareSync } from 'bcryptjs';
import { describe, expect, it } from 'vitest';
import {
  deliveryFeeCents,
  distanceTenthsKm,
  etaMinutes,
  isWithinRadius,
} from '../../src/city/delivery-estimate.ts';
import { buildSeedData, SEED_PASSWORD } from './build.ts';

const agora = new Date('2027-01-31T15:00:00Z'); // meio-dia em Brasília
const dados = buildSeedData(agora);
const { users, districts, addresses, stores, openingHours, menuCategories, menuItems } = dados;
const { orders, orderItems, statusEvents, payments, deliveries, reviews } = dados;

const porId = <T extends { id: string }>(lista: T[]) => new Map(lista.map((x) => [x.id, x]));
const lojaPorId = porId(stores);
const eventosDe = Map.groupBy(statusEvents, (evento) => evento.orderId);
const pagamentosDe = Map.groupBy(payments, (pagamento) => pagamento.orderId);
const itensDe = Map.groupBy(orderItems, (item) => item.orderId);
const doPapel = (role: string) => users.filter((user) => user.role === role);

describe('cidade', () => {
  it('é igual toda vez que é montada na mesma hora', () => {
    expect(buildSeedData(agora)).toEqual(dados);
  });

  it('muda só o histórico quando é montada em outra hora', () => {
    const outra = buildSeedData(new Date('2027-06-10T02:30:00Z'));
    expect(outra.menuItems).toEqual(menuItems);
    expect(outra.addresses).toEqual(addresses);
    expect(outra.users.map(({ id }) => id)).toEqual(users.map(({ id }) => id));
  });

  it('conta a mesma história em qualquer hora e em qualquer dia', () => {
    // Sem as datas e sem os pedidos de hoje, que dependem da hora, tem que sobrar o mesmo.
    const historia = (now: string) => {
      const cidade = buildSeedData(new Date(now));
      return {
        lojas: cidade.stores.map(({ name, ratingAvg, ratingCount }) => [
          name,
          ratingAvg,
          ratingCount,
        ]),
        pedidos: cidade.orders
          .slice(0, 240)
          .map(({ code, status, totalCents }) => [code, status, totalCents]),
      };
    };
    const base = historia('2027-02-03T12:00:00Z'); // 9h em Brasília
    expect(historia('2027-02-03T23:00:00Z')).toEqual(base);
    expect(historia('2027-02-04T03:01:00Z')).toEqual(base); // virou o dia
    expect(historia('2027-07-21T15:00:00Z')).toEqual(base);
  });

  it('tem a quantidade combinada de cada coisa', () => {
    expect(districts).toHaveLength(12);
    expect(doPapel('CUSTOMER')).toHaveLength(50);
    expect(doPapel('STORE_OWNER')).toHaveLength(20);
    expect(doPapel('COURIER')).toHaveLength(10);
    expect(doPapel('ADMIN')).toHaveLength(1);
    expect(stores).toHaveLength(20);
    expect(menuItems).toHaveLength(300);
  });

  it('só usa e-mails que não existem de verdade', () => {
    expect(users.every(({ email }) => email.endsWith('@example.com'))).toBe(true);
  });

  it('guarda o hash da senha que está na documentação', () => {
    const hashes = new Set(users.map(({ passwordHash }) => passwordHash));
    expect(hashes.size).toBe(1);
    expect(compareSync(SEED_PASSWORD, [...hashes][0]!)).toBe(true);
  });

  it('dá a cada cliente exatamente um endereço padrão', () => {
    for (const cliente of doPapel('CUSTOMER')) {
      const dele = addresses.filter(({ userId }) => userId === cliente.id);
      expect(dele.filter(({ isDefault }) => isDefault)).toHaveLength(1);
    }
  });
});

describe('lojas', () => {
  it('cada uma entrega em alguns bairros e não entrega em outros', () => {
    for (const loja of stores) {
      const atendidos = districts.filter((bairro) =>
        isWithinRadius(distanceTenthsKm(loja, bairro), loja.deliveryRadiusKm),
      );
      expect(atendidos.length, loja.name).toBeGreaterThan(0);
      expect(atendidos.length, loja.name).toBeLessThan(districts.length);
    }
  });

  it('têm os casos de horário que valem testar', () => {
    const passaDaMeiaNoite = openingHours.some((h) => h.closesAt < h.opensAt);
    const fechaAlgumDia = stores.some(
      (loja) => openingHours.filter((h) => h.storeId === loja.id).length < 7,
    );
    expect({ passaDaMeiaNoite, fechaAlgumDia }).toEqual({
      passaDaMeiaNoite: true,
      fechaAlgumDia: true,
    });
  });

  it('têm itens indisponíveis, mas nenhuma está sem nada para vender', () => {
    expect(menuItems.some(({ isAvailable }) => !isAvailable)).toBe(true);
    for (const loja of stores) {
      const categorias = menuCategories.filter((c) => c.storeId === loja.id).map(({ id }) => id);
      const itens = menuItems.filter((item) => categorias.includes(item.menuCategoryId));
      expect(itens.filter(({ isAvailable }) => isAvailable).length).toBeGreaterThan(5);
    }
  });

  it('mostram a média das próprias avaliações', () => {
    for (const loja of stores) {
      const pedidos = new Set(orders.filter((o) => o.storeId === loja.id).map(({ id }) => id));
      const notas = reviews.filter((r) => pedidos.has(r.orderId)).map((r) => r.storeRating);
      const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : 0;
      expect(loja.ratingCount).toBe(notas.length);
      expect(loja.ratingAvg).toBeCloseTo(media, 10);
    }
  });
});

describe('pedidos', () => {
  it('só trazem pedidos que já terminaram, e dos dois jeitos', () => {
    expect(orders.length).toBeGreaterThanOrEqual(240);
    expect(new Set(orders.map(({ status }) => status))).toEqual(new Set(['ENTREGUE', 'CANCELADO']));
  });

  it('têm alguns de hoje, para o resumo do dia não começar vazio', () => {
    const inicioDeHoje = new Date('2027-01-31T03:00:00Z'); // meia-noite em Brasília
    const deHoje = (now: string) =>
      buildSeedData(new Date(now)).orders.filter(({ createdAt }) => createdAt >= inicioDeHoje);
    expect(deHoje('2027-02-01T02:00:00Z')).toHaveLength(20); // 23h
    // Logo depois da meia-noite, nenhum pedido de hoje teria tido tempo de terminar.
    expect(deHoje('2027-01-31T03:05:00Z')).toHaveLength(0);
  });

  it('têm códigos que não se repetem', () => {
    expect(new Set(orders.map(({ code }) => code)).size).toBe(orders.length);
  });

  it('têm a conta certa', () => {
    for (const pedido of orders) {
      const loja = lojaPorId.get(pedido.storeId)!;
      const itens = itensDe.get(pedido.id)!;
      const distancia = distanceTenthsKm(loja, pedido.addressSnapshot);
      expect(pedido.subtotalCents).toBe(
        itens.reduce((soma, item) => soma + item.unitPriceCents * item.quantity, 0),
      );
      expect(pedido.subtotalCents).toBeGreaterThanOrEqual(loja.minOrderCents);
      expect(isWithinRadius(distancia, loja.deliveryRadiusKm)).toBe(true);
      expect(pedido.deliveryFeeCents).toBe(deliveryFeeCents(distancia));
      expect(pedido.totalCents).toBe(pedido.subtotalCents + pedido.deliveryFeeCents);
      expect(pedido.etaMinutes).toBe(etaMinutes(loja.avgPrepMinutes, distancia));
    }
  });

  it('foram feitos com a loja aberta', () => {
    const formato = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Sao_Paulo',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const dias = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (const pedido of orders) {
      const partes = Object.fromEntries(
        formato.formatToParts(pedido.createdAt).map(({ type, value }) => [type, value]),
      );
      const hora = `${partes['hour']}:${partes['minute']}`;
      const hoje = dias.indexOf(partes['weekday']!);
      const ontem = (hoje + 6) % 7;
      const aberta = openingHours
        .filter(({ storeId }) => storeId === pedido.storeId)
        .some(({ weekday, opensAt, closesAt }) => {
          if (opensAt < closesAt) return weekday === hoje && hora >= opensAt && hora < closesAt;
          return (weekday === hoje && hora >= opensAt) || (weekday === ontem && hora < closesAt);
        });
      expect(aberta, `${lojaPorId.get(pedido.storeId)!.name} ${partes['weekday']} ${hora}`).toBe(
        true,
      );
    }
  });

  it('têm um histórico em ordem, que termina no status do pedido e nunca no futuro', () => {
    for (const pedido of orders) {
      const eventos = eventosDe.get(pedido.id)!;
      expect(eventos[0]).toMatchObject({ from: null, to: 'CRIADO', at: pedido.createdAt });
      expect(eventos.at(-1)!.to).toBe(pedido.status);
      expect(eventos.at(-1)!.at.getTime()).toBeLessThanOrEqual(agora.getTime());
      for (const [i, evento] of eventos.slice(1).entries()) {
        expect(evento.from).toBe(eventos[i]!.to);
        expect(evento.at.getTime()).toBeGreaterThan(eventos[i]!.at.getTime());
      }
    }
  });

  it('entregues foram pagos; cancelados não ficaram com o dinheiro', () => {
    for (const pedido of orders) {
      const status = (pagamentosDe.get(pedido.id) ?? []).map((pagamento) => pagamento.status);
      if (pedido.status === 'ENTREGUE') {
        expect(status.filter((s) => s === 'APROVADO')).toHaveLength(1);
        expect(status).not.toContain('ESTORNADO');
      } else {
        expect(status).not.toContain('APROVADO');
        expect(pedido.cancelReason).toBeTruthy();
      }
    }
  });

  it('não pagos são cancelados pelo sistema 15 minutos depois', () => {
    const naoPagos = orders.filter((o) => o.cancelReason === 'pagamento não concluído');
    expect(naoPagos.length).toBeGreaterThan(0);
    for (const pedido of naoPagos) {
      const fim = eventosDe.get(pedido.id)!.at(-1)!;
      expect(fim).toMatchObject({ from: 'CRIADO', to: 'CANCELADO', actorId: null });
      expect(fim.at.getTime() - pedido.createdAt.getTime()).toBe(15 * 60_000);
    }
  });

  it('nunca põem o mesmo entregador em duas entregas ao mesmo tempo', () => {
    const viagens = deliveries.map((entrega) => {
      const eventos = eventosDe.get(entrega.orderId)!;
      const quando = (to: string) => eventos.find((evento) => evento.to === to)!.at.getTime();
      return { ...entrega, inicio: quando('PRONTO'), fim: quando('ENTREGUE') };
    });
    expect(viagens).toHaveLength(orders.filter((o) => o.status === 'ENTREGUE').length);
    for (const doEntregador of Map.groupBy(viagens, (v) => v.courierId).values()) {
      const emOrdem = doEntregador.toSorted((a, b) => a.inicio - b.inicio);
      for (const [i, viagem] of emOrdem.slice(1).entries()) {
        expect(viagem.inicio).toBeGreaterThanOrEqual(emOrdem[i]!.fim);
      }
    }
  });

  it('só têm avaliação depois da entrega e em até 7 dias', () => {
    expect(reviews.length).toBeGreaterThan(50);
    for (const avaliacao of reviews) {
      const entregue = eventosDe.get(avaliacao.orderId)!.at(-1)!;
      expect(entregue.to).toBe('ENTREGUE');
      const espera = avaliacao.createdAt.getTime() - entregue.at.getTime();
      expect(espera).toBeGreaterThanOrEqual(0);
      expect(espera).toBeLessThanOrEqual(7 * 24 * 60 * 60_000);
      expect(avaliacao.createdAt.getTime()).toBeLessThanOrEqual(agora.getTime());
    }
  });
});
