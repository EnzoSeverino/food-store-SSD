import { NavLink } from 'react-router-dom'

import { cn } from '@/shared/lib/cn'
import type { NavGroup } from '@/shared/config/navigation'

export interface SidebarNavProps {
  groups: NavGroup[]
  open: boolean
  onNavigate?: () => void
}

export function SidebarNav({ groups, open, onNavigate }: SidebarNavProps) {
  if (groups.length === 0) {
    return null
  }

  return (
    <nav
      id="app-shell-nav"
      aria-label="Navegación principal"
      className={cn(
        'border-b border-slate-200 bg-white md:block',
        open ? 'block' : 'hidden',
      )}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 md:flex-row md:gap-8">
        {groups.map((group) => (
          <div key={group.id}>
            <p
              id={`app-shell-nav-${group.id}`}
              className="text-xs font-semibold tracking-wide text-slate-500 uppercase"
            >
              {group.label}
            </p>
            <ul
              aria-labelledby={`app-shell-nav-${group.id}`}
              className="mt-2 flex flex-col gap-1 md:flex-row md:gap-3"
            >
              {group.items.map((item) => (
                <li key={item.id}>
                  <NavLink
                    to={item.path}
                    end={item.path === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'block rounded px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                        isActive
                          ? 'bg-brand-50 font-medium text-brand-700'
                          : 'text-slate-600 hover:text-brand-700',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}
