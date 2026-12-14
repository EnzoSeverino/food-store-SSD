import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { App } from '@/app/App'
import { ConfigError } from '@/app/config-error'
import { createAppRouter } from '@/app/router'
import { installSessionHandlers } from '@/app/session'
import { loadEnv, type EnvResult } from '@/shared/config/env'

export function bootstrap(envResult: EnvResult = loadEnv()): Root {
  const container = document.getElementById('root')

  if (!container) {
    throw new Error('Root element #root not found in index.html')
  }

  const root = createRoot(container)

  if (!envResult.ok) {
    root.render(
      <StrictMode>
        <ConfigError variable={envResult.variable} reason={envResult.reason} />
      </StrictMode>,
    )

    return root
  }

  installSessionHandlers()

  root.render(
    <StrictMode>
      <App router={createAppRouter()} />
    </StrictMode>,
  )

  return root
}
