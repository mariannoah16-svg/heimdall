import { NavLink, Outlet, useNavigation } from 'react-router';

const links = [
  { to: '/', label: 'Incidents', end: true },
  { to: '/deploys', label: 'Deploys', end: false },
  { to: '/services', label: 'Services', end: false },
];

export function Layout() {
  const navigation = useNavigation();
  const loading = navigation.state === 'loading';

  return (
    <div className="min-h-screen">
      <div
        role="progressbar"
        aria-label="Loading page"
        aria-hidden={!loading}
        className={`fixed inset-x-0 top-0 h-0.5 bg-slate-900 transition-opacity ${loading ? 'animate-pulse opacity-100' : 'opacity-0'}`}
      />
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-8 px-4 py-3">
          <span className="font-semibold tracking-tight">
            Heimdall <span className="font-normal text-slate-500">— What Changed?</span>
          </span>
          <nav aria-label="Main" className="flex gap-1">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `rounded px-3 py-1.5 text-sm ${
                    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
