import type { ConfiguracionItem } from '@/shared/api'
import { Input } from '@/shared/ui'

import { configDescription, configInputAttributes, configLabel } from '../model/config-catalog'
import { formatConfigAudit } from '../model/format'

export interface ConfigFieldProps {
  item: ConfiguracionItem
  value: string
  error?: string | null
  disabled?: boolean
  onChange: (value: string) => void
}

export function ConfigField({
  item,
  value,
  error,
  disabled = false,
  onChange,
}: ConfigFieldProps) {
  const attributes = configInputAttributes(item.tipo)

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4">
      <Input
        label={configLabel(item.clave)}
        name={item.clave}
        type={attributes.type}
        step={attributes.step}
        inputMode={attributes.inputMode}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        error={error ?? undefined}
        hint={configDescription(item.clave)}
      />
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
        <span>Valor guardado: {item.valor}</span>
        <span aria-hidden="true">·</span>
        <span>{formatConfigAudit(item)}</span>
      </div>
    </div>
  )
}
