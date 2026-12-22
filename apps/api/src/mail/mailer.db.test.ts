// Usa o Mailpit de verdade, que sobe junto com o banco no Docker Compose.
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createSmtpMailer } from './mailer.ts';

const host = process.env['SMTP_HOST'] || 'localhost';
const port = Number(process.env['SMTP_PORT'] ?? 1025);
const MAILPIT = `http://localhost:${process.env['MAIL_UI_PORT'] ?? 8025}/api/v1`;

it('entrega o e-mail na caixa de teste, com acentos e o link inteiro', async () => {
  const to = `${randomUUID()}@example.com`; // não esbarra nos e-mails que já estão lá
  const link = `http://localhost:5173/redefinir-senha#token=${'a'.repeat(43)}`;
  await createSmtpMailer({ host, port }).send({ to, subject: 'Olá, coração', text: link });

  const search = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${to}`)}`);
  const { messages } = (await search.json()) as { messages: { ID: string }[] };
  expect(messages).toHaveLength(1);
  const message = await (await fetch(`${MAILPIT}/message/${messages[0]?.ID}`)).json();
  expect(message).toMatchObject({ Subject: 'Olá, coração', To: [{ Address: to }] });
  expect((message as { Text: string }).Text.trim()).toBe(link);
});

it('avisa quando o servidor de e-mail não responde', async () => {
  const mailer = createSmtpMailer({ host: '127.0.0.1', port: 1 });
  await expect(mailer.send({ to: 'a@example.com', subject: 'a', text: 'a' })).rejects.toThrow();
});
