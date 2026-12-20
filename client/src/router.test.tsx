import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { routes } from './router';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

describe('routes', () => {
  it('renders the incidents board at / with the main navigation', () => {
    renderAt('/');

    expect(screen.getByRole('heading', { name: 'Incidents' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toHaveTextContent('Deploys');
    expect(nav).toHaveTextContent('Services');
  });

  it('renders the incident detail route with its id', () => {
    renderAt('/incidents/abc123');

    expect(screen.getByText('abc123')).toBeInTheDocument();
  });

  it('renders a not-found page for unknown paths', () => {
    renderAt('/nope');

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
