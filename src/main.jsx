import React, { lazy, Suspense, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp, useSyncState } from './lib/app.jsx';
import { sync as syncEngine } from './lib/sync.js';
import { nextOn } from './lib/flags.js';
import { ToastProvider, Guard, asset } from './components/ui.jsx';
import Shell from './components/Shell.jsx';
import { Login, ForgotPassword, ResetPassword, Onboarding } from './pages/Auth.jsx';
import { ClinicChooser, Locked, useClinicLocked, DemoStart, AdminPayments } from './pages/Access.jsx';
import { t } from './lib/i18n.js';
import { IS_LOCAL } from './lib/config.js';
import { frameGuard } from './lib/frameGuard.js';

// قبل أي رندر: لو إحنا جوه iframe بتاع حد تاني، ما نرسمش التطبيق أصلاً.
frameGuard();

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Today = lazy(() => import('./pages/Today.jsx'));
const FollowUp = lazy(() => import('./pages/FollowUp.jsx'));
const Patients = lazy(() => import('./pages/Patients.jsx').then((m) => ({ default: m.PatientList })));
const PatientForm = lazy(() => import('./pages/Patients.jsx').then((m) => ({ default: m.PatientForm })));
const PatientRecord = lazy(() => import('./pages/PatientRecord.jsx'));
const AssessmentForm = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.AssessmentForm })));
const SessionForm = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.SessionForm })));
// الشاشات الجديدة، وهي الأساسية للكل (lib/flags.js)
const NextAssessment = lazy(() => import('./next/Assessment.jsx'));
const NextSession = lazy(() => import('./next/Session.jsx'));
const FollowUps = lazy(() => import('./next/Leads.jsx'));
const NextShell = lazy(() => import('./next/home/Shell.jsx'));
const HomeScreen = lazy(() => import('./next/home/Home.jsx'));
const More = lazy(() => import('./next/home/Home.jsx').then((m) => ({ default: m.More })));
const MoneyPage = lazy(() => import('./next/home/MoneyPage.jsx'));
const Approve = lazy(() => import('./next/home/Approve.jsx'));
const Approvals = lazy(() => import('./components/Approvals.jsx').then((m) => ({ default: m.ApprovalsPage })));
// صفحتين من غير حساب؛ السيرفر بيقفلهم لحد ما المركز يفتحهم
const BookPage = lazy(() => import('./next/Public.jsx').then((m) => ({ default: m.BookPage })));
const IntakePage = lazy(() => import('./next/Public.jsx').then((m) => ({ default: m.IntakePage })));
const DischargeForm = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.DischargeForm })));
const Cosign = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.CosignQueue })));
const Schedule = lazy(() => import('./pages/Schedule.jsx').then((m) => ({ default: m.Schedule })));
const BookVisit = lazy(() => import('./pages/Schedule.jsx').then((m) => ({ default: m.BookVisit })));
const Billing = lazy(() => import('./pages/Billing.jsx').then((m) => ({ default: m.Billing })));
const InvoiceForm = lazy(() => import('./pages/Billing.jsx').then((m) => ({ default: m.InvoiceForm })));
const InvoiceView = lazy(() => import('./pages/Billing.jsx').then((m) => ({ default: m.InvoiceView })));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const ReportsHome = lazy(() => import('./next/fin/Index.jsx'));
const ReportPage = lazy(() => import('./next/fin/View.jsx'));
const Inventory = lazy(() => import('./pages/Inventory.jsx'));
const Expenses = lazy(() => import('./pages/Expenses.jsx'));
const Staff = lazy(() => import('./pages/Staff.jsx').then((m) => ({ default: m.Staff })));
const StaffForm = lazy(() => import('./pages/Staff.jsx').then((m) => ({ default: m.StaffForm })));
const Payroll = lazy(() => import('./pages/Staff.jsx').then((m) => ({ default: m.Payroll })));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Activity = lazy(() => import('./pages/Activity.jsx'));
const Shifts = lazy(() => import('./pages/Shifts.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Print = lazy(() => import('./pages/Print.jsx'));
const Landing = lazy(() => import('./pages/Landing.jsx'));
const Legal = lazy(() => import('./pages/Legal.jsx'));
const Checkout = lazy(() => import('./pages/Checkout.jsx'));

function Loading() {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <img className="loading-mark" src={asset('brand/physiolize-icon-crimson.svg')} alt="" width="56" height="56" />
      <span className="loading-word muted">{t('loading')}</span>
    </div>
  );
}

// A new version waits until the person chooses to reload, so a half-written note is never cut off.
const updates = { ready: false, listeners: new Set(), apply: null };
updates.apply = registerSW({
  onNeedRefresh() { updates.ready = true; updates.listeners.forEach((f) => f()); },
});

function UpdateBanner() {
  const [ready, setReady] = useState(updates.ready);
  useEffect(() => { const f = () => setReady(true); updates.listeners.add(f); return () => updates.listeners.delete(f); }, []);
  if (!ready) return null;
  return (
    <div role="status" className={`fixed ${nextOn() ? 'bottom-20 lg:bottom-4' : 'bottom-4'} inset-x-4 sm:inset-x-auto sm:end-4 z-50 panel panel-pad flex items-center gap-3 shadow-lifted`}>
      <span className="text-body-s">{t('update_ready')}</span>
      <button type="button" className="btn-primary btn-sm" onClick={() => updates.apply(true)}>{t('reload')}</button>
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="panel panel-pad max-w-sm text-center space-y-3" role="alert">
          <h1 className="text-title-3 title">{t('app_crashed')}</h1>
          <p className="muted text-body-s">{t('app_crashed_body')}</p>
          <button type="button" className="btn-primary btn-md" onClick={() => (updates.ready ? updates.apply(true) : window.location.reload())}>{t('reload')}</button>
        </div>
      </div>
    );
  }
}

function Home() {
  const { me } = useApp();
  return <Navigate to={nextOn() ? '/home' : me?.home_route || '/dashboard'} replace />;
}

function Gate() {
  const { session, membershipsLoaded, memberships, clinicId, me, recovery, needsClinicChoice, ended } = useApp();
  const sync = useSyncState();
  const loc = useLocation();
  const locked = useClinicLocked();
  if (session === undefined) return <Loading />;
  if (recovery && loc.pathname !== '/reset-password') return <Navigate to="/reset-password" replace />;
  // Visitors who are not signed in see the public homepage at the root address.
  if (!session) return loc.pathname === '/' && !ended ? <Landing /> : <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (!membershipsLoaded && !memberships.length) return <Loading />;
  if (needsClinicChoice) return <ClinicChooser />;
  if (!clinicId) return <Navigate to="/onboarding" replace />;
  // No active subscription: the clinic shows only how to subscribe.
  if (locked) return <Locked />;
  if (sync.loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="panel panel-pad max-w-sm text-center space-y-3" role="alert">
          <p className="text-body">{t('sync_load_failed')}</p>
          <button type="button" className="btn-primary btn-md" onClick={() => syncEngine.retryOpen()}>{t('try_again')}</button>
        </div>
      </div>
    );
  }
  if (!sync.ready || !me) return <div className="min-h-screen flex items-center justify-center"><div className="text-center muted" role="status">{t('sync_first_load')}</div></div>;
  return nextOn() ? <NextShell /> : <Shell />;
}

function GuestOnly({ children }) {
  const { session } = useApp();
  const loc = useLocation();
  if (session === undefined) return <Loading />;
  return session ? <Navigate to={loc.state?.from || '/'} replace /> : children;
}

function App() {
  const loc = useLocation();
  return (
    <ErrorBoundary key={loc.pathname}>
    <UpdateBanner />
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup" element={<Navigate to={IS_LOCAL ? '/login' : '/subscribe'} replace />} />
        <Route path="/subscribe" element={IS_LOCAL ? <Navigate to="/" replace /> : <Checkout />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/print/:kind/:id" element={<Print />} />
        <Route path="/book/:slug" element={<BookPage />} />
        <Route path="/intake/:token" element={<IntakePage />} />
        <Route path="/welcome" element={<Landing />} />
        <Route path="/privacy" element={<Legal kind="privacy" />} />
        <Route path="/terms" element={<Legal kind="terms" />} />
        {!IS_LOCAL && <Route path="/demo" element={<DemoStart />} />}
        {!IS_LOCAL && <Route path="/admin/payments" element={<AdminPayments />} />}
        <Route element={<Gate />}>
          <Route index element={<Home />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/today" element={nextOn() ? <Navigate to="/home" replace /> : <Guard perm="clinical.edit"><Today /></Guard>} />
          <Route path="/follow-up" element={<Guard perm="patients.view"><Guard perm="schedule.view">{nextOn() ? <FollowUps /> : <FollowUp />}</Guard></Guard>} />
          <Route path="/patients" element={<Guard perm="patients.view"><Patients /></Guard>} />
          <Route path="/patients/new" element={<Guard perm="patients.edit"><PatientForm /></Guard>} />
          <Route path="/patients/:id" element={<Guard perm="patients.view"><PatientRecord /></Guard>} />
          <Route path="/patients/:id/edit" element={<Guard perm="patients.edit"><PatientForm /></Guard>} />
          <Route path="/patients/:id/assessment/new" element={<Guard perm="clinical.edit">{nextOn() ? <NextAssessment /> : <AssessmentForm />}</Guard>} />
          <Route path="/assessments/:noteId" element={<Guard perm="clinical.view">{nextOn() ? <NextAssessment /> : <AssessmentForm />}</Guard>} />
          <Route path="/patients/:id/session/new" element={<Guard perm="clinical.edit">{nextOn() ? <NextSession /> : <SessionForm />}</Guard>} />
          <Route path="/sessions/:noteId" element={<Guard perm="clinical.view">{nextOn() ? <NextSession /> : <SessionForm />}</Guard>} />
          <Route path="/patients/:id/discharge" element={<Guard perm="clinical.edit"><DischargeForm /></Guard>} />
          <Route path="/cosign" element={<Guard perm="sessions.cosign">{nextOn() ? <Approve /> : <Cosign />}</Guard>} />
          <Route path="/approvals" element={<Guard perm="staff.manage"><Approvals /></Guard>} />
          {nextOn() && <Route path="/leads" element={<Navigate to="/follow-up?tab=leads" replace />} />}
          {nextOn() && <Route path="/home" element={<HomeScreen />} />}
          {nextOn() && <Route path="/more" element={<More />} />}
          {nextOn() && <Route path="/money" element={<Guard perm="billing.view"><Guard perm="reports.financial"><MoneyPage /></Guard></Guard>} />}
          {nextOn() && <Route path="/insurance" element={<Guard perm="billing.view"><Billing only="insurance" /></Guard>} />}
          <Route path="/queue" element={<Navigate to="/schedule" replace />} />
          <Route path="/schedule" element={<Guard perm="schedule.view"><Schedule /></Guard>} />
          <Route path="/schedule/new" element={<Guard perm="schedule.edit"><BookVisit /></Guard>} />
          <Route path="/schedule/:apptId" element={<Guard perm="schedule.edit"><BookVisit /></Guard>} />
          <Route path="/shifts" element={<Guard perm="schedule.view"><Shifts /></Guard>} />
          <Route path="/billing" element={<Guard perm="billing.view"><Billing /></Guard>} />
          <Route path="/billing/invoice/new" element={<Guard perm="billing.edit"><InvoiceForm /></Guard>} />
          <Route path="/invoices/:invId" element={<Guard perm="billing.view"><InvoiceView /></Guard>} />
          <Route path="/reports" element={<Guard perm={['reports.view', 'reports.financial']}>{nextOn() ? <ReportsHome /> : <Reports />}</Guard>} />
          {nextOn() && <Route path="/reports/:key" element={<Guard perm={['reports.view', 'reports.financial']}><ReportPage /></Guard>} />}
          <Route path="/inventory" element={<Guard perm="inventory.view"><Inventory /></Guard>} />
          <Route path="/expenses" element={<Guard perm="expenses.view"><Expenses /></Guard>} />
          <Route path="/staff" element={<Guard perm={['staff.view', 'staff.manage']}><Staff /></Guard>} />
          <Route path="/staff/new" element={<Guard perm="staff.manage"><StaffForm /></Guard>} />
          <Route path="/staff/:staffId" element={<Guard perm={['staff.view', 'staff.manage']}><StaffForm /></Guard>} />
          <Route path="/payroll" element={<Guard perm="payroll.view"><Payroll /></Guard>} />
          <Route path="/settings" element={<Guard perm="settings.manage"><Settings /></Guard>} />
          <Route path="/activity" element={<Guard perm="audit.view"><Activity /></Guard>} />
          <Route path="/profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <AppProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
