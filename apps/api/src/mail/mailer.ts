import { createTransport } from 'nodemailer';

export type Mail = { to: string; subject: string; text: string };

/**
 * Quem manda os e-mails. O resto da API só conhece isto, e não o SMTP: para trocar por um
 * serviço de verdade, basta escrever outra função que devolva um Mailer.
 */
export type Mailer = { send: (mail: Mail) => Promise<void> };

const FROM = 'Alforje <nao-responda@alforje.example>';
// Sem limite, um servidor que não responde seguraria a conexão por minutos.
const TIMEOUT_MS = 10_000;

/**
 * Manda pelo SMTP, o protocolo que os servidores de e-mail falam entre si. No seu computador,
 * quem recebe é o Mailpit, que não usa senha nem criptografia.
 */
export function createSmtpMailer({ host, port }: { host: string; port: number }): Mailer {
  const transport = createTransport({
    host,
    port,
    secure: false,
    ignoreTLS: true,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  return {
    async send(mail) {
      await transport.sendMail({ from: FROM, ...mail });
    },
  };
}
