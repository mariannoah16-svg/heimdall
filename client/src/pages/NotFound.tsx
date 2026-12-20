import { Link } from 'react-router';

export function NotFound() {
  return (
    <section>
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link to="/" className="mt-2 inline-block text-sm text-blue-700 underline">
        Back to incidents
      </Link>
    </section>
  );
}
