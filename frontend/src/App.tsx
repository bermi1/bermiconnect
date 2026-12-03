import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { lazy, ReactNode } from 'react';
import { useAuth } from './lib/auth';
import { tokenStore } from './lib/api';
import AppLayout from './components/AppLayout';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const QuickSend = lazy(() => import('./pages/QuickSend'));
const Campaigns = lazy(() => import('./pages/Campaigns'));
const CampaignWizard = lazy(() => import('./pages/CampaignWizard'));
const CampaignDetail = lazy(() => import('./pages/CampaignDetail'));
const Contacts = lazy(() => import('./pages/Contacts'));
const Templates = lazy(() => import('./pages/Templates'));
const SenderIds = lazy(() => import('./pages/SenderIds'));
const Messages = lazy(() => import('./pages/Messages'));
const Wallet = lazy(() => import('./pages/Wallet'));
const BuySms = lazy(() => import('./pages/BuySms'));
const Admin = lazy(() => import('./pages/Admin'));
const SendHub = lazy(() => import('./pages/SendHub'));
const SendFromExcel = lazy(() => import('./pages/SendFromExcel'));
const Reports = lazy(() => import('./pages/Reports'));
const Developers = lazy(() => import('./pages/Developers'));
const Settings = lazy(() => import('./pages/Settings'));
import Landing from './pages/Landing';
import { Login, Register } from './pages/Auth';
import { Spinner } from './components/ui';

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (!tokenStore.get()) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (loading && !user) return <div className="min-h-screen grid place-items-center"><Spinner className="h-6 w-6 text-brand" /></div>;
  return <>{children}</>;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user?.is_admin ? <>{children}</> : <Navigate to="/app" replace />;
}

/** Old "Top up" links (/app/wallet?topup=1) go to Buy SMS. */
function WalletOrBuy() {
  const [sp] = useSearchParams();
  return sp.get('topup') ? <Navigate to="/app/buy" replace /> : <Wallet />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/app" element={<Protected><AppLayout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="send" element={<SendHub />} />
        <Route path="send/quick" element={<QuickSend />} />
        <Route path="send/excel" element={<SendFromExcel />} />
        <Route path="reports" element={<Reports />} />
        <Route path="buy" element={<BuySms />} />
        <Route path="admin" element={<AdminOnly><Admin /></AdminOnly>} />
        <Route path="campaigns" element={<Campaigns />} />
        <Route path="campaigns/new" element={<CampaignWizard />} />
        <Route path="campaigns/:id" element={<CampaignDetail />} />
        <Route path="contacts" element={<Contacts />} />
        <Route path="templates" element={<Templates />} />
        <Route path="sender-ids" element={<SenderIds />} />
        <Route path="messages" element={<Messages />} />
        <Route path="wallet" element={<WalletOrBuy />} />
        <Route path="developers" element={<Developers />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
