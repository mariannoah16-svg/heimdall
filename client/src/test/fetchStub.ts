import { vi } from 'vitest';

type Handler = { status?: number; body: unknown };

/**
 * Stubs global fetch with responses keyed by "METHOD /api/path?query". A key without
 * a method matches GET. Unmatched requests fail the test loudly.
 */
export function stubFetch(routes: Record<string, Handler | unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const route = routes[`${method} ${url}`] ?? (method === 'GET' ? routes[url] : undefined);
    if (route === undefined) throw new Error(`Unexpected fetch: ${method} ${url}`);
    const { status = 200, body } =
      route && typeof route === 'object' && 'body' in route ? (route as Handler) : { body: route };
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
