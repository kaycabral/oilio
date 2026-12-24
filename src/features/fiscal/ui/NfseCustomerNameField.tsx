import { Input, Label } from '@cbrl/design'

export function NfseCustomerNameField({
  id,
  taxId,
  disabled,
}: {
  id: string
  taxId: string
  disabled: boolean
}) {
  if (taxId.replace(/\D/g, '') === '') return null
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Nome ou razão social do cliente</Label>
      <Input
        autoComplete="off"
        id={id}
        name="customerName"
        required
        minLength={2}
        maxLength={150}
        disabled={disabled}
      />
    </div>
  )
}
