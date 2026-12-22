const FINAL = '_test';

/** Troca o banco do endereço pelo banco de testes: ".../alforje" vira ".../alforje_test". */
export function testDatabaseUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (!url.pathname.endsWith(FINAL)) url.pathname += FINAL;
  return url.href;
}
