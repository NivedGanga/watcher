import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ApiProvider } from './lib/ApiContext';
import { AlertsProvider } from './lib/alerts';
import { SignIn } from './components/SignIn';
import { DashboardPage } from './pages/DashboardPage';
import { ApprovalPage } from './pages/ApprovalPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { NotificationNavigation } from './components/NotificationNavigation';
import { AppSkeleton } from './components/Skeleton';

function Root() {
  const { user, loading } = useAuth();
  if (loading) return <AppSkeleton />;
  return user ? <AlertsProvider key={user.uid}><DashboardPage /></AlertsProvider> : <SignIn />;
}

export default function App() {
  return (
    <BrowserRouter>
      <NotificationNavigation />
      <AuthProvider>
        <ApiProvider>
          <Routes>
            <Route path="/" element={<Root />} />
            <Route path="/history" element={<Root />} />
            <Route path="/settings" element={<Root />} />
            <Route path="/device" element={<ApprovalPage />} />
            <Route path="/connect" element={<ApprovalPage />} />
            <Route path="/privacy" element={<PlaceholderPage title="Privacy" />} />
            <Route path="/terms" element={<PlaceholderPage title="Terms" />} />
          </Routes>
        </ApiProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
