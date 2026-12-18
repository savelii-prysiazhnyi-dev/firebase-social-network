import { useQuery } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { apiClient } from './lib/api';

interface HealthResponse {
  status: string;
}

interface ReadyResponse {
  status: string;
  firestore: string;
}

function StatusPage() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const { data } = await apiClient.get<HealthResponse>('/health');
      return data;
    },
  });

  const ready = useQuery({
    queryKey: ['ready'],
    queryFn: async () => {
      const { data } = await apiClient.get<ReadyResponse>('/ready');
      return data;
    },
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <header className="space-y-2">
        <p className="text-xs font-semibold tracking-widest text-sky-400 uppercase">
          Phase 0 — Foundation
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-white">
          Chirp — Firebase Microblog
        </h1>
        <p className="text-sm text-slate-400">
          React + Vite + Tailwind SPA connected to the NestJS 12 Firebase Cloud
          Function.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h2 className="text-xs font-medium tracking-wider text-slate-400 uppercase">
            API Liveness (/api/health)
          </h2>
          <p className="mt-2 text-lg font-semibold">
            {health.isPending
              ? 'Checking...'
              : health.isError
                ? 'Offline'
                : health.data.status.toUpperCase()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h2 className="text-xs font-medium tracking-wider text-slate-400 uppercase">
            Firestore Readiness (/api/ready)
          </h2>
          <p className="mt-2 text-lg font-semibold">
            {ready.isPending
              ? 'Checking...'
              : ready.isError
                ? 'Unavailable'
                : `${ready.data.status.toUpperCase()} (${ready.data.firestore})`}
          </p>
        </div>
      </section>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<StatusPage />} />
      </Routes>
    </BrowserRouter>
  );
}
