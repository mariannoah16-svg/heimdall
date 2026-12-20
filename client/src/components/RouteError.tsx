import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

/** Fallback for errors thrown while rendering or loading a route. */
export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Something went wrong.';

  return (
    <div role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="mt-2 text-slate-600">{message}</p>
      <Link to="/" className="mt-4 inline-block text-sm text-blue-700 underline">
        Back to incidents
      </Link>
    </div>
  );
}
