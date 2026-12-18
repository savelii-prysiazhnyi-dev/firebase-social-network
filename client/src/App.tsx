import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AuthProvider } from './features/auth/AuthContext';
import { ProtectedRoute } from './features/auth/components/ProtectedRoute';
import { FeedPlaceholderPage } from './features/feed/FeedPlaceholderPage';

function SettingsPlaceholder() {
  return (
    <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
      <h1 className="text-xl font-semibold text-text-primary">Settings</h1>
      <p className="mt-2 text-sm text-text-secondary">
        Profile &amp; security settings loading in Commit 6.
      </p>
    </div>
  );
}

function PublicProfilePlaceholder() {
  return (
    <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
      <h1 className="text-xl font-semibold text-text-primary">Profile</h1>
      <p className="mt-2 text-sm text-text-secondary">
        Public profile view loading in Commit 6.
      </p>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppLayout>
          <Routes>
            <Route path="/" element={<FeedPlaceholderPage />} />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <SettingsPlaceholder />
                </ProtectedRoute>
              }
            />
            <Route path="/users/:uid" element={<PublicProfilePlaceholder />} />
            <Route path="*" element={<FeedPlaceholderPage />} />
          </Routes>
        </AppLayout>
      </AuthProvider>
    </BrowserRouter>
  );
}
