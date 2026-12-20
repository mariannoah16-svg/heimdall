import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

const respond = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api', () => {
  it('sends the status list comma-separated', async () => {
    const fetchMock = respond(200, { incidents: [] });
    vi.stubGlobal('fetch', fetchMock);

    await api.listIncidents({ status: ['open', 'acknowledged'], service: 'search' });

    expect(fetchMock.mock.calls[0][0]).toBe('/api/incidents?status=open%2Cacknowledged&service=search');
  });

  it('turns an error response into an ApiError with field errors', async () => {
    vi.stubGlobal(
      'fetch',
      respond(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: { fieldErrors: { commitSha: ['Bad SHA'] }, formErrors: [] },
        },
      }),
    );

    const error = await api.createDeploy({ service: 's', version: 'v', commitSha: 'x', author: 'a' }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(error.fieldErrors).toEqual({ commitSha: ['Bad SHA'] });
  });

  it('maps a 409 duplicate onto the clashing field', async () => {
    vi.stubGlobal(
      'fetch',
      respond(409, { error: { code: 'DUPLICATE', message: 'exists', details: { keyValue: { name: 'search' } } } }),
    );

    const error = await api.createService({ name: 'search', ownerTeam: 't', onCall: 'o' }).catch((e) => e);

    expect(error.fieldErrors).toEqual({ name: ['Already exists'] });
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    await expect(api.listServices()).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
