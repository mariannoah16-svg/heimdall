import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from './router';
import { stubFetch } from './test/fetchStub';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const ACTIVE = '/api/incidents?status=open%2Cacknowledged';

const health = (ingestAuth: boolean, demoMode = false) => ({
  status: 'ok',
  db: 'up',
  uptimeSeconds: 1,
  ingestAuth,
  demoMode,
});

/** What GET /api/incidents returns, plus the board's two other requests. */
const board = (path: string, incidents: unknown[] = [], { demoMode = false, summary = {} } = {}) => ({
  [path]: {
    incidents,
    summary: { openCritical: 0, openWarning: 0, acknowledged: 0, openWithSuspectPct: 0, ...summary },
  },
  '/api/services': { services: [] },
  '/api/health': health(false, demoMode),
});

const incident = {
  _id: 'i1',
  fingerprint: 'f'.repeat(64),
  service: 'checkout-api',
  alertname: 'HighErrorRate',
  title: 'Checkout 5xx rate above 5%',
  severity: 'critical',
  labels: {},
  status: 'open',
  isOpen: true,
  firstSeenAt: '2026-12-20T10:00:00.000Z',
  lastSeenAt: '2026-12-20T10:05:00.000Z',
  occurrences: 3,
};

describe('routes', () => {
  it('renders the incidents board at / with the main navigation', async () => {
    stubFetch(board(ACTIVE));

    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'Incidents' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toHaveTextContent('Deploys');
    expect(nav).toHaveTextContent('Services');
  });

  it('renders a not-found page for unknown paths', async () => {
    renderAt('/nope');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('incidents board', () => {
  it('opens on open + acknowledged and links each incident to its detail page', async () => {
    const fetchMock = stubFetch(board(ACTIVE, [{ ...incident, suspectDeploy: null }]));

    renderAt('/');

    const link = await screen.findByRole('link', { name: 'Checkout 5xx rate above 5%' });
    expect(link).toHaveAttribute('href', '/incidents/i1');
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveDisplayValue('Open + acknowledged');
    expect(fetchMock).toHaveBeenCalledWith(ACTIVE, expect.anything());
  });

  it('asks for every status with ?status=all', async () => {
    const fetchMock = stubFetch(board('/api/incidents'));

    renderAt('/?status=all');

    expect(await screen.findByText('No incidents recorded yet.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/incidents', expect.anything());
  });

  it('asks for resolved only with ?status=resolved', async () => {
    const fetchMock = stubFetch(board('/api/incidents?status=resolved'));

    renderAt('/?status=resolved');

    expect(await screen.findByText('No resolved incidents.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveDisplayValue('Resolved');
    expect(fetchMock).toHaveBeenCalledWith('/api/incidents?status=resolved', expect.anything());
  });

  it('shows the quiet-day empty state by default', async () => {
    stubFetch(board(ACTIVE));

    renderAt('/');

    expect(await screen.findByText('No open or acknowledged incidents — quiet day.')).toBeInTheDocument();
  });

  it('shows an error state when incidents fail to load', async () => {
    stubFetch({
      [ACTIVE]: { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Database down' } } },
      '/api/services': { services: [] },
    });

    renderAt('/');

    expect(await screen.findByRole('alert')).toHaveTextContent('Database down');
  });

  it('shows the likely deploy on each row, or that there is none', async () => {
    const suspectDeploy = { version: 'v2.4.1', commitSha: 'e2d5b88aa', minutesBeforeAlert: 3 };
    stubFetch(
      board(ACTIVE, [
        { ...incident, suspectDeploy },
        { ...incident, _id: 'i2', title: 'Search is slow', suspectDeploy: null },
      ]),
    );

    renderAt('/');

    const withDeploy = await screen.findByRole('row', { name: /Checkout 5xx/ });
    expect(withDeploy).toHaveTextContent('⚠ v2.4.1 · 3 min before');
    const without = screen.getByRole('row', { name: /Search is slow/ });
    expect(without).toHaveTextContent('no recent deploy');
    expect(without).not.toHaveTextContent('⚠');
  });

  it('shows the summary of active incidents, also when the list is empty', async () => {
    stubFetch(
      board('/api/incidents?status=resolved', [], {
        summary: { openCritical: 2, openWarning: 1, acknowledged: 4, openWithSuspectPct: 43 },
      }),
    );

    renderAt('/?status=resolved');

    const strip = await screen.findByRole('region', { name: 'All active incidents' });
    const figures = Object.fromEntries(
      within(strip)
        .getAllByRole('term')
        .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
    );
    expect(figures).toEqual({
      'Open critical': '2',
      'Open warning': '1',
      Acknowledged: '4',
      'With a recent deploy': '43%',
    });
  });
});

describe('simulate button', () => {
  const BUTTON = { name: 'Simulate an incident' };

  it('is hidden outside demo mode', async () => {
    stubFetch(board(ACTIVE));

    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'Incidents' })).toBeInTheDocument();
    expect(screen.queryByRole('button', BUTTON)).not.toBeInTheDocument();
  });

  it('is hidden, and the board still loads, when health cannot be read', async () => {
    stubFetch({ ...board(ACTIVE), '/api/health': { status: 503, body: { status: 'degraded' } } });

    renderAt('/');

    expect(await screen.findByText('No open or acknowledged incidents — quiet day.')).toBeInTheDocument();
    expect(screen.queryByRole('button', BUTTON)).not.toBeInTheDocument();
  });

  it('creates an incident and opens it', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch({
      ...board(ACTIVE, [], { demoMode: true }),
      'POST /api/demo/simulate': { status: 201, body: { incidentId: 'new1' } },
      '/api/incidents/new1': {
        incident: { ...incident, _id: 'new1', title: 'Demo: checkout error spike', timeline: [] },
        service: null,
        suspectDeploys: [],
      },
    });
    renderAt('/');

    await user.click(await screen.findByRole('button', BUTTON));

    expect(await screen.findByRole('heading', { name: 'Demo: checkout error spike' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('shows the rate limit inline and stays on the board', async () => {
    const user = userEvent.setup();
    stubFetch({
      ...board(ACTIVE, [], { demoMode: true }),
      'POST /api/demo/simulate': {
        status: 429,
        body: { error: { code: 'RATE_LIMITED', message: 'Too many requests: limit is 6 per minute' } },
      },
    });
    renderAt('/');

    await user.click(await screen.findByRole('button', BUTTON));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests: limit is 6 per minute');
    expect(screen.getByRole('button', BUTTON)).toBeEnabled();
  });
});

describe('incident detail', () => {
  const detail = (overrides: Record<string, unknown> = {}, suspectDeploys: unknown[] = []) => ({
    incident: {
      ...incident,
      labels: { region: 'eu-west-1' },
      timeline: [{ at: '2026-12-20T10:00:00.000Z', type: 'alert', message: 'Alert fired: Checkout 5xx rate above 5%' }],
      ...overrides,
    },
    service: {
      _id: 's1',
      name: 'checkout-api',
      ownerTeam: 'Payments',
      onCall: 'pay-oncall',
      runbookUrl: 'https://rb.example.com/checkout',
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
    },
    suspectDeploys,
  });

  const suspect = (version: string, minutesBeforeAlert: number, isMostRecent: boolean) => ({
    _id: version,
    service: 'checkout-api',
    version,
    commitSha: 'c47a09e1234',
    author: 'priya',
    deployedAt: '2026-12-20T09:50:00.000Z',
    minutesBeforeAlert,
    isMostRecent,
  });

  it('shows suspect deploys newest first with the most recent one marked', async () => {
    stubFetch({
      '/api/incidents/i1': detail({}, [suspect('v1.42.1', 2, true), suspect('v1.42.0', 11, false)]),
    });

    renderAt('/incidents/i1');

    const panel = await screen.findByRole('region', { name: 'What changed?' });
    const items = within(panel).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('v1.42.1');
    expect(items[0]).toHaveTextContent('most recent change');
    expect(items[0]).toHaveTextContent('2 min before first alert');
    expect(items[1]).not.toHaveTextContent('most recent change');
    expect(panel).toHaveTextContent('not a proven cause');
    expect(screen.getByRole('link', { name: 'Open runbook' })).toHaveAttribute('href', 'https://rb.example.com/checkout');
    expect(screen.getByText('Alert fired: Checkout 5xx rate above 5%')).toBeInTheDocument();
  });

  it('says so when no deploys fall in the window', async () => {
    stubFetch({ '/api/incidents/i1': detail() });

    renderAt('/incidents/i1');

    expect(
      await screen.findByText(/in the 30 minutes before the first alert\.$/, { selector: 'p.border-dashed' }),
    ).toBeInTheDocument();
  });

  it('shows Not found for a missing incident', async () => {
    stubFetch({
      '/api/incidents/missing': { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Incident not found' } } },
    });

    renderAt('/incidents/missing');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not found');
    expect(alert).toHaveTextContent('Incident not found');
  });

  it('acknowledges with a note and reloads the incident', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch({
      '/api/incidents/i1': detail(),
      'PATCH /api/incidents/i1/status': { incident: { ...incident, status: 'acknowledged' } },
    });
    renderAt('/incidents/i1');

    await user.type(await screen.findByRole('textbox', { name: /Note/ }), 'Rolling back');
    await user.click(screen.getByRole('button', { name: 'Acknowledge' }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => url === '/api/incidents/i1')).toHaveLength(2),
    );
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ status: 'acknowledged', note: 'Rolling back' });
  });

  it('shows only Resolve when acknowledged', async () => {
    stubFetch({ '/api/incidents/i1': detail({ status: 'acknowledged' }) });
    renderAt('/incidents/i1');

    expect(await screen.findByRole('button', { name: 'Resolve' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
  });

  it('shows a 409 inline', async () => {
    const user = userEvent.setup();
    stubFetch({
      '/api/incidents/i1': detail(),
      'PATCH /api/incidents/i1/status': {
        status: 409,
        body: { error: { code: 'INVALID_TRANSITION', message: 'Cannot change status from resolved to acknowledged' } },
      },
    });
    renderAt('/incidents/i1');

    await user.click(await screen.findByRole('button', { name: 'Acknowledge' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot change status from resolved to acknowledged');
  });
});

describe('deploys page', () => {
  const services = [
    {
      _id: '1',
      name: 'checkout-api',
      ownerTeam: 'Payments',
      onCall: 'pay-oncall',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    },
  ];

  it('lists deploys filtered by ?service', async () => {
    const fetchMock = stubFetch({
      '/api/deploys?service=checkout-api': {
        deploys: [
          {
            _id: 'd1',
            service: 'checkout-api',
            version: 'v1.42.1',
            commitSha: 'e2d5b88aa',
            author: 'alex',
            deployedAt: '2026-12-20T10:00:00.000Z',
          },
        ],
      },
      '/api/services': { services },
      '/api/health': health(false),
    });

    renderAt('/deploys?service=checkout-api');

    expect(await screen.findByText('v1.42.1')).toBeInTheDocument();
    expect(screen.getByText('e2d5b88')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/deploys?service=checkout-api', expect.anything());
  });

  it('shows an empty state and asks for a service first when none exist', async () => {
    stubFetch({ '/api/deploys': { deploys: [] }, '/api/services': { services: [] }, '/api/health': health(false) });

    renderAt('/deploys');

    expect(await screen.findByText('No deploys recorded yet')).toBeInTheDocument();
    expect(screen.getByText(/Register a service first/)).toBeInTheDocument();
  });

  it('shows the record form when ingest needs no token (development)', async () => {
    stubFetch({ '/api/deploys': { deploys: [] }, '/api/services': { services }, '/api/health': health(false) });

    renderAt('/deploys');

    expect(await screen.findByRole('form', { name: 'Record a deploy' })).toBeInTheDocument();
    expect(screen.queryByText(/Deploys are recorded by your pipeline/)).not.toBeInTheDocument();
  });

  it('hides the record form and shows pipeline instructions when ingest needs a token', async () => {
    stubFetch({ '/api/deploys': { deploys: [] }, '/api/services': { services }, '/api/health': health(true) });

    renderAt('/deploys');

    expect(await screen.findByText(/Deploys are recorded by your pipeline/)).toBeInTheDocument();
    expect(screen.getByText(/Authorization: Bearer \$INGEST_TOKEN/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Record a deploy' })).not.toBeInTheDocument();
  });

  it('hides the record form if health cannot be read', async () => {
    stubFetch({
      '/api/deploys': { deploys: [] },
      '/api/services': { services },
      '/api/health': { status: 503, body: { status: 'degraded' } },
    });

    renderAt('/deploys');

    expect(await screen.findByText(/Deploys are recorded by your pipeline/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Record a deploy' })).not.toBeInTheDocument();
  });
});

describe('services page', () => {
  it('lists registered services', async () => {
    stubFetch({
      '/api/services': {
        services: [
          {
            _id: '1',
            name: 'checkout-api',
            ownerTeam: 'Payments',
            onCall: 'pay-oncall',
            runbookUrl: 'https://rb.example.com',
            createdAt: '2026-12-20T10:00:00.000Z',
            updatedAt: '2026-12-20T10:00:00.000Z',
          },
        ],
      },
    });

    renderAt('/services');

    expect(await screen.findByText('checkout-api')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Runbook' })).toHaveAttribute('href', 'https://rb.example.com');
  });

  it('shows an empty state when there are none', async () => {
    stubFetch({ '/api/services': { services: [] } });

    renderAt('/services');

    expect(await screen.findByText('No services yet')).toBeInTheDocument();
  });

  it('shows an error state when the API fails', async () => {
    stubFetch({ '/api/services': { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Database down' } } } });

    renderAt('/services');

    expect(await screen.findByRole('alert')).toHaveTextContent('Database down');
  });
});
