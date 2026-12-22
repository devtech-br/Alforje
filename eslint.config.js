// Configuração do ESLint para o monorepo inteiro.
// O ESLint aponta erros e más práticas no código; o Prettier (configurado à parte)
// cuida só da formatação. O eslint-config-prettier desliga as regras que brigariam com ele.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  // Pastas geradas automaticamente: não faz sentido analisar.
  globalIgnores(['**/node_modules/', '**/dist/', '**/coverage/', '**/generated/']),

  js.configs.recommended,
  tseslint.configs.recommended,

  // Código que roda no Node.js (API, código compartilhado, scripts e configurações).
  {
    files: ['apps/api/**', 'packages/**', 'infra/**', '*.js'],
    languageOptions: { globals: globals.node },
  },

  // Código que roda no navegador (site).
  {
    files: ['apps/web/**'],
    languageOptions: { globals: globals.browser },
  },

  prettier,
]);
