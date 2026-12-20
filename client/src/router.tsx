import { createBrowserRouter, type RouteObject } from 'react-router';
import { Layout } from './components/Layout';
import { Loading } from './components/Loading';
import { RouteError } from './components/RouteError';
import { Deploys, deploysLoader } from './pages/Deploys';
import { IncidentDetail, incidentLoader } from './pages/IncidentDetail';
import { IncidentsBoard, incidentsLoader } from './pages/IncidentsBoard';
import { NotFound } from './pages/NotFound';
import { Services, servicesLoader } from './pages/Services';

/** Exported separately so tests can mount the same tree in a memory router. */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    // Shown while the first page's loader runs.
    hydrateFallbackElement: <Loading />,
    children: [
      { index: true, element: <IncidentsBoard />, loader: incidentsLoader, errorElement: <RouteError /> },
      { path: 'incidents/:id', element: <IncidentDetail />, loader: incidentLoader, errorElement: <RouteError /> },
      { path: 'deploys', element: <Deploys />, loader: deploysLoader, errorElement: <RouteError /> },
      { path: 'services', element: <Services />, loader: servicesLoader, errorElement: <RouteError /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
