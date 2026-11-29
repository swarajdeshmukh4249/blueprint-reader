import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { ClerkProvider } from '@clerk/clerk-react'
import RequireAuth from '@/components/RequireAuth'
import AppShell from '@/components/AppShell'
import Home from '@/pages/Home'

const About = lazy(() => import('@/pages/About'))
const Contact = lazy(() => import('@/pages/Contact'))
const Pricing = lazy(() => import('@/pages/Pricing'))
const Teams = lazy(() => import('@/pages/Teams'))
const Privacy = lazy(() => import('@/pages/Privacy'))
const Terms = lazy(() => import('@/pages/Terms'))
const NotFound = lazy(() => import('@/pages/NotFound'))
const Results = lazy(() => import('@/pages/Results'))
const Upload = lazy(() => import('@/pages/Upload'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const SignIn = lazy(() => import('@/pages/SignIn'))
const SignUp = lazy(() => import('@/pages/SignUp'))
const EnterpriseAnalytics = lazy(() => import('@/pages/EnterpriseAnalytics'))
const NewAnalytics = lazy(() => import('@/pages/NewAnalytics'))
const FloorComparison = lazy(() => import('@/pages/FloorComparison'))
const PublicShare = lazy(() => import('@/pages/PublicShare'))
const PublicView = lazy(() => import('@/pages/PublicView'))
const CostBenchmarking = lazy(() => import('@/pages/CostBenchmarking'))
const ProjectDetail = lazy(() => import('@/pages/ProjectDetail'))
const Settings = lazy(() => import('@/pages/Settings'))
const Profile = lazy(() => import('@/pages/Profile'))
const ExportCenter = lazy(() => import('@/pages/ExportCenter'))
const Help = lazy(() => import('@/pages/Help'))
const TeamManagement = lazy(() => import('@/pages/TeamManagement'))
const Viewer = lazy(() => import('@/pages/Viewer'))
const ScaleCalibrationPage = lazy(() => import('@/pages/ScaleCalibrationPage'))
const CalibrationHistory = lazy(() => import('@/pages/CalibrationHistory'))

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || ''

function RouteLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink/15 border-t-accent" />
    </div>
  )
}

export default function App() {
  if (!clerkPubKey || clerkPubKey.includes('your_clerk')) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, fontFamily: 'system-ui' }}>
        <div style={{ maxWidth: 520 }}>
          <h1 style={{ fontSize: 22, marginBottom: 12 }}>Missing Clerk publishable key</h1>
          <p style={{ lineHeight: 1.5, marginBottom: 12 }}>
            Create <code>frontend/.env</code> with{' '}
            <code>VITE_CLERK_PUBLISHABLE_KEY=pk_test_...</code> (same value as{' '}
            <code>CLERK_PUBLISHABLE_KEY</code> in <code>backend/.env</code>), then restart{' '}
            <code>npm run dev</code>.
          </p>
        </div>
      </div>
    )
  }

  return (
    <ClerkProvider publishableKey={clerkPubKey}>
      <BrowserRouter>
        <Suspense fallback={<RouteLoading />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Home />} />
              <Route path="/upload" element={<Upload />} />
              <Route path="/results/:fileId?" element={<Results />} />
              <Route path="/about" element={<About />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/teams" element={<Teams />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/contact" element={<Contact />} />
              <Route
                path="/dashboard"
                element={
                  <RequireAuth>
                    <Dashboard />
                  </RequireAuth>
                }
              />
              <Route path="/new-analytics" element={<NewAnalytics />} />
              <Route
                path="/enterprise-dashboard"
                element={
                  <RequireAuth>
                    <EnterpriseAnalytics />
                  </RequireAuth>
                }
              />
              <Route
                path="/floor-comparison/:projectId"
                element={
                  <RequireAuth>
                    <FloorComparison />
                  </RequireAuth>
                }
              />
              <Route
                path="/public-share/:projectId"
                element={
                  <RequireAuth>
                    <PublicShare />
                  </RequireAuth>
                }
              />
              <Route
                path="/cost-benchmarking/:projectId"
                element={
                  <RequireAuth>
                    <CostBenchmarking />
                  </RequireAuth>
                }
              />
              <Route
                path="/project/:projectId"
                element={
                  <RequireAuth>
                    <ProjectDetail />
                  </RequireAuth>
                }
              />
              <Route
                path="/settings"
                element={
                  <RequireAuth>
                    <Settings />
                  </RequireAuth>
                }
              />
              <Route
                path="/profile"
                element={
                  <RequireAuth>
                    <Profile />
                  </RequireAuth>
                }
              />
              <Route
                path="/exports"
                element={
                  <RequireAuth>
                    <ExportCenter />
                  </RequireAuth>
                }
              />
              <Route
                path="/help"
                element={
                  <RequireAuth>
                    <Help />
                  </RequireAuth>
                }
              />
              <Route
                path="/team"
                element={
                  <RequireAuth>
                    <TeamManagement />
                  </RequireAuth>
                }
              />
              <Route path="/viewer" element={<Viewer />} />
              <Route
                path="/scale-calibration"
                element={
                  <RequireAuth>
                    <ScaleCalibrationPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/calibration-history"
                element={
                  <RequireAuth>
                    <CalibrationHistory />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Route>
            {/* Public routes (no auth required) */}
            <Route path="/share/:token" element={<PublicView />} />
            <Route path="/sign-in" element={<SignIn />} />
            <Route path="/sign-up" element={<SignUp />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ClerkProvider>
  )
}
