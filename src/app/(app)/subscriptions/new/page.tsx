import { redirect } from 'next/navigation'

export default function NewSubscriptionPage(): never {
  redirect('/subscriptions?new=1')
}
