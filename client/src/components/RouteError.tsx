import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { ApiError } from '../api';
import { ErrorState } from './ErrorState';

/** Fallback for errors thrown while loading or rendering a route. */
export function RouteError() {
  const error = useRouteError();
  const notFound =
    (error instanceof ApiError && error.status === 404) ||
    (isRouteErrorResponse(error) && error.status === 404);
  const shown = isRouteErrorResponse(error) ? new Error(`${error.status} ${error.statusText}`) : error;

  return (
    <div className="mx-auto max-w-xl py-8">
      <ErrorState
        error={shown}
        title={notFound ? 'Not found' : 'Something went wrong'}
        onRetry={notFound ? undefined : () => window.location.reload()}
      />
      <Link to="/" className="mt-4 inline-block text-sm text-blue-700 underline">
        Back to incidents
      </Link>
    </div>
  );
}
