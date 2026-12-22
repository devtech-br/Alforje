import { mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

// Cobertura: quantas linhas do código algum teste executou. É um piso, e não uma prova: uma
// linha pode rodar num teste que não confere nada.
const MINIMUM = { lines: 80 };

export default mergeConfig(base, {
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/**/*.test.ts'],
      reporter: ['text', 'html'],
      // As partes que mexem com dinheiro não podem ficar abaixo do mínimo.
      thresholds: {
        'src/cart/**': MINIMUM,
        'src/orders/**': MINIMUM,
        'src/order-state/**': MINIMUM,
        'src/payments/**': MINIMUM,
      },
    },
  },
});
