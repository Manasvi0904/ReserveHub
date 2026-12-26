import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { GuestRoute } from './components/routing/GuestRoute.jsx';
import { ProtectedRoute } from './components/routing/ProtectedRoute.jsx';
import { RoleRoute } from './components/routing/RoleRoute.jsx';
import { AuthProvider } from './context/AuthProvider.jsx';
import DashboardLayout from './layouts/DashboardLayout.jsx';
import AdminBookingsPage from './pages/AdminBookingsPage.jsx';
import AdminDashboardPage from './pages/AdminDashboardPage.jsx';
import AdminResourcesPage from './pages/AdminResourcesPage.jsx';
import AdminUsersPage from './pages/AdminUsersPage.jsx';
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MyBookingsPage from './pages/MyBookingsPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import ResourceBookingPage from './pages/ResourceBookingPage.jsx';
import ResourcesPage from './pages/ResourcesPage.jsx';
import UserDashboardPage from './pages/UserDashboardPage.jsx';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />

          <Route element={<GuestRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<RoleRoute allowedRoles={['faculty', 'club_head']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/dashboard" element={<UserDashboardPage />} />
                <Route path="/resources" element={<ResourcesPage />} />
                <Route path="/resources/:id/book" element={<ResourceBookingPage />} />
                <Route path="/my-bookings" element={<MyBookingsPage />} />
              </Route>
            </Route>

            <Route element={<RoleRoute allowedRoles={['admin']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
                <Route path="/admin/users" element={<AdminUsersPage />} />
                <Route path="/admin/resources" element={<AdminResourcesPage />} />
                <Route path="/admin/bookings" element={<AdminBookingsPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
