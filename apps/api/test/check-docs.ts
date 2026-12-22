// Confere, em todos os testes, se a resposta da API é igual ao que a documentação promete.
// Se um campo mudar no código e ninguém atualizar o arquivo .docs.ts, o teste falha.
import type { RequestListener, ServerResponse } from 'node:http';
import { allDocs } from '../src/docs/all-docs.ts';
import { errorBody } from '../src/docs/common-schemas.ts';
import { fullPath } from '../src/docs/openapi.ts';
import { errorCodesOf } from '../src/docs/route-doc.ts';

/** Erros que qualquer rota pode dar. A documentação fala deles uma vez só, no começo. */
const GENERAL_CODES = ['BAD_REQUEST', 'INVALID_JSON', 'PAYLOAD_TOO_LARGE', 'INTERNAL_ERROR'];

const routes = allDocs.map((doc) => ({
  doc,
  pattern: new RegExp(`^${fullPath(doc).replace(/\{\w+\}/g, '[^/]+')}$`),
  // "/store-orders/summary" ganha de "/store-orders/{id}".
  params: doc.path.split('{').length,
}));

/** Diz o que está diferente da documentação, ou null se está tudo certo. */
export function findDocProblem(
  method: string,
  url: string,
  status: number,
  body: string,
): string | null {
  const path = url.split('?')[0] ?? '';
  const [route] = routes
    .filter(({ doc, pattern }) => doc.method === method.toLowerCase() && pattern.test(path))
    .sort((a, b) => a.params - b.params);
  if (!route) return null; // uma rota que não existe

  const success = route.doc.success[status];
  if (success) {
    if (success.body === 'image') return null;
    if (!success.body) return body ? 'a documentação diz que a resposta não tem corpo' : null;
    const result = success.body.safeParse(JSON.parse(body));
    return result.success ? null : result.error.message;
  }
  const error = errorBody.safeParse(JSON.parse(body || '{}'));
  if (!error.success) return `o status ${status} não está na documentação`;
  const { code } = error.data.error;
  const isExpected =
    GENERAL_CODES.includes(code) || errorCodesOf(route.doc)[status]?.includes(code);
  return isExpected ? null : `o erro ${status} ${code} não está na documentação`;
}

/** Embrulha a API: uma resposta fora da documentação vira um erro 500, e o teste falha. */
export function checkingDocs(app: RequestListener): RequestListener {
  return (req, res) => {
    const end = res.end.bind(res) as (chunk?: unknown, encoding?: unknown) => ServerResponse;
    res.end = ((chunk?: unknown, encoding?: unknown) => {
      const { method = '', url = '' } = req;
      const isText = typeof chunk === 'string' || Buffer.isBuffer(chunk);
      const problem = findDocProblem(method, url, res.statusCode, isText ? String(chunk) : '');
      if (!problem) return end(chunk, encoding);
      const text = `Fora da documentação: ${method} ${url}: ${problem}`;
      console.error(text);
      res.statusCode = 500;
      res.removeHeader('Content-Length');
      return end(text);
    }) as typeof res.end;
    app(req, res);
  };
}
