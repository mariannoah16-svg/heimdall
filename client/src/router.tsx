import { createBrowserRouter, type RouteObject } from 'react-router';
import { Layout } from './components/Layout';
import { RouteError } from './components/RouteError';
import { Deploys } from './pages/Deploys';
import { IncidentDetail } from './pages/IncidentDetail';
import { IncidentsBoard } from './pages/IncidentsBoard';
import { NotFound } from './pages/NotFound';
import { Services } from './pages/Services';

/** Exported separately so tests can mount the same tree in a memory router. */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <IncidentsBoard /> },
      { path: 'incidents/:id', element: <IncidentDetail /> },
      { path: 'deploys', element: <Deploys /> },
      { path: 'services', element: <Services /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
