import { Route, Routes } from 'react-router'

import Layout from './components/Layout'
import RequireAuth from './components/RequireAuth'
import BoardPage from './pages/BoardPage'
import JobsPage from './pages/JobsPage'
import LoginPage from './pages/LoginPage'
import StatsPage from './pages/StatsPage'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<JobsPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route
          path="board"
          element={
            <RequireAuth>
              <BoardPage />
            </RequireAuth>
          }
        />
        <Route
          path="stats"
          element={
            <RequireAuth>
              <StatsPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<p className="text-slate-500">Page not found.</p>} />
      </Route>
    </Routes>
  )
}
