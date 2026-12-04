'use client'

import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'

type TimeField = {
  value: string | undefined
  onChange: (value: string) => void
  options: readonly string[] | null
  min?: string
  disabled?: boolean
}

function TimeSelect({
  id,
  name,
  label,
  field,
  emptyLabel,
}: {
  id: string
  name: string
  label: string
  field: TimeField
  emptyLabel: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-ui font-medium">
        {label}
      </Label>
      {field.options ? (
        <Select
          name={name}
          required
          value={field.value}
          onValueChange={field.onChange}
          disabled={field.disabled}
        >
          <SelectTrigger id={id}>
            <SelectValue placeholder="Selecione…" />
          </SelectTrigger>
          <SelectContent>
            {field.options.length === 0 ? (
              <SelectItem value={field.value || '09:00'} disabled>
                {emptyLabel}
              </SelectItem>
            ) : (
              field.options.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          type="time"
          name={name}
          value={field.value ?? ''}
          min={field.min}
          onChange={(e) => field.onChange(e.target.value)}
          required
        />
      )}
    </div>
  )
}

/** @remarks Start and end of a booking side by side; the operator sets both, independent of the service duration. */
export function AppointmentTimeFields({ start, end }: { start: TimeField; end: TimeField }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <TimeSelect
        id="appointment-startTime"
        name="startTime"
        label="Início"
        field={start}
        emptyLabel="Sem horários na grade"
      />
      <TimeSelect
        id="appointment-endTime"
        name="endTime"
        label="Fim"
        field={end}
        emptyLabel="Sem horário livre depois"
      />
    </div>
  )
}
