import { Outlet } from 'react-router-dom'

export function PrivateLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Outlet />
    </div>
  )
}
