import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AuthProvider } from './features/auth/AuthContext';
import { ProtectedRoute } from './features/auth/components/ProtectedRoute';
import { FeedPlaceholderPage } from './features/feed/FeedPlaceholderPage';
import { PublicProfilePage } from './features/profile/pages/PublicProfilePage';
import { SettingsPage } from './features/profile/pages/SettingsPage';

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
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/users/:uid" element={<PublicProfilePage />} />
            <Route path="*" element={<FeedPlaceholderPage />} />
          </Routes>
        </AppLayout>
      </AuthProvider>
    </BrowserRouter>
  );
}
