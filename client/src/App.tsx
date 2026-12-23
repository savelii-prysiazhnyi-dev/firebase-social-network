import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AuthProvider } from './features/auth/AuthContext';
import { ProtectedRoute } from './features/auth/components/ProtectedRoute';
import { FeedPage } from './features/feed/FeedPage';
import { MyPostsPage } from './features/posts/pages/MyPostsPage';
import { PostDetailPage } from './features/posts/pages/PostDetailPage';
import { PublicProfilePage } from './features/profile/pages/PublicProfilePage';
import { SettingsPage } from './features/profile/pages/SettingsPage';
import { NotificationsPage } from './features/realtime/pages/NotificationsPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppLayout>
          <Routes>
            <Route path="/" element={<FeedPage />} />
            <Route
              path="/my-posts"
              element={
                <ProtectedRoute>
                  <MyPostsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/posts/:id" element={<PostDetailPage />} />
            <Route
              path="/notifications"
              element={
                <ProtectedRoute>
                  <NotificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/users/:uid" element={<PublicProfilePage />} />
            <Route path="*" element={<FeedPage />} />
          </Routes>
        </AppLayout>
      </AuthProvider>
    </BrowserRouter>
  );
}
