import type {
  ApiErrorDetails,
  Deploy,
  Health,
  Incident,
  IncidentDetail,
  IncidentListItem,
  IncidentStatus,
  IncidentSummary,
  NewDeploy,
  NewService,
  Service,
} from './types';

/** An error from the API ({ error: { code, message, details } }) or from failing to reach it. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetails | null;

  constructor(status: number, code: string, message: string, details: ApiErrorDetails | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Per-field messages. A 409 duplicate is mapped onto the field(s) that clashed. */
  get fieldErrors(): Record<string, string[]> {
    const fromDetails = this.details?.fieldErrors ?? {};
    if (this.code === 'DUPLICATE' && this.details?.keyValue) {
      const duplicates = Object.fromEntries(
        Object.keys(this.details.keyValue).map((field) => [field, ['Already exists']]),
      );
      return { ...duplicates, ...fromDetails };
    }
    return fromDetails;
  }

  get formErrors(): string[] {
    return this.details?.formErrors ?? [];
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...init.headers },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the Heimdall server.');
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'HTTP_ERROR',
      error?.message ?? `Request failed with status ${response.status}`,
      error?.details ?? null,
    );
  }
  return body as T;
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const api = {
  getHealth: (signal?: AbortSignal) => request<Health>('/health', { signal }),

  listServices: (signal?: AbortSignal) =>
    request<{ services: Service[] }>('/services', { signal }).then((b) => b.services),

  createService: (input: NewService) =>
    request<{ service: Service }>('/services', post(input)).then((b) => b.service),

  listDeploys: (params: { service?: string }, signal?: AbortSignal) =>
    request<{ deploys: Deploy[] }>(`/deploys${query(params)}`, { signal }).then((b) => b.deploys),

  createDeploy: (input: NewDeploy) =>
    request<{ deploy: Deploy }>('/deploys', post(input)).then((b) => b.deploy),

  listIncidents: (params: { status?: IncidentStatus[]; service?: string }, signal?: AbortSignal) =>
    request<{ incidents: IncidentListItem[]; summary: IncidentSummary }>(
      `/incidents${query({ status: params.status?.join(','), service: params.service })}`,
      { signal },
    ),

  getIncident: (id: string, signal?: AbortSignal) =>
    request<IncidentDetail>(`/incidents/${encodeURIComponent(id)}`, { signal }),

  updateIncidentStatus: (id: string, input: { status: IncidentStatus; note?: string }) =>
    request<{ incident: Incident }>(`/incidents/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }).then((b) => b.incident),

  /** Demo mode only: creates a synthetic incident and returns its id. */
  simulateIncident: () =>
    request<{ incidentId: string }>('/demo/simulate', { method: 'POST' }).then((b) => b.incidentId),
};
