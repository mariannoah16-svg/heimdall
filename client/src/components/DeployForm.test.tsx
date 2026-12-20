import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test/fetchStub';
import type { Service } from '../types';
import { DeployForm } from './DeployForm';

const services: Service[] = [
  {
    _id: '1',
    name: 'checkout-api',
    ownerTeam: 'Payments',
    onCall: 'pay-oncall',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DeployForm', () => {
  it('shows server field errors next to the fields they belong to', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch({
      'POST /api/deploys': {
        status: 400,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: {
              fieldErrors: {
                commitSha: ['Commit SHA must be 7–40 hexadecimal characters'],
                author: ['Author is required'],
              },
              formErrors: [],
            },
          },
        },
      },
    });
    const onCreated = vi.fn();
    render(<DeployForm services={services} onCreated={onCreated} />);

    await user.selectOptions(screen.getByLabelText('Service'), 'checkout-api');
    await user.type(screen.getByLabelText('Version'), 'v1.42.0');
    await user.type(screen.getByLabelText('Commit SHA'), 'xyz');
    await user.click(screen.getByRole('button', { name: 'Record deploy' }));

    const commit = screen.getByLabelText('Commit SHA');
    expect(await screen.findByText('Commit SHA must be 7–40 hexadecimal characters')).toBeInTheDocument();
    expect(commit).toHaveAttribute('aria-invalid', 'true');
    expect(commit).toHaveAccessibleDescription('Commit SHA must be 7–40 hexadecimal characters');
    expect(screen.getByLabelText('Author')).toHaveAccessibleDescription('Author is required');
    expect(screen.getByLabelText('Version')).toHaveAttribute('aria-invalid', 'false');
    // Field values are kept so the user can fix them.
    expect(commit).toHaveValue('xyz');
    expect(onCreated).not.toHaveBeenCalled();

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      service: 'checkout-api',
      version: 'v1.42.0',
      commitSha: 'xyz',
    });
  });

  it('shows the unknown-service error on the service field', async () => {
    const user = userEvent.setup();
    stubFetch({
      'POST /api/deploys': {
        status: 422,
        body: {
          error: {
            code: 'UNKNOWN_SERVICE',
            message: 'Unknown service',
            details: { fieldErrors: { service: ['No service named "checkout-api" is registered'] }, formErrors: [] },
          },
        },
      },
    });
    render(<DeployForm services={services} defaultService="checkout-api" onCreated={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Record deploy' }));

    await screen.findByText('No service named "checkout-api" is registered');
    expect(screen.getByLabelText('Service')).toHaveAccessibleDescription(
      'No service named "checkout-api" is registered',
    );
  });
});
