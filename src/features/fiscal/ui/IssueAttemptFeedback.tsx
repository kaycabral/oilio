import { FieldError } from '@cbrl/design'

/** @remarks One message per failed issue: the fresh error of this try, else the stored reason of the last one. */
export function IssueAttemptFeedback({
  error,
  lastAttempt,
}: {
  error: string | null
  lastAttempt: string | null
}) {
  if (error) return <FieldError>{error}</FieldError>
  if (lastAttempt)
    return <p className="text-ui text-destructive">Última tentativa: {lastAttempt}</p>
  return null
}
