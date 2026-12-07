'use client'

import { WhatsappAction } from '@/components/WhatsappAction'
import type { Customer } from '@/domain'
import { formatBrazilPhone } from '@cbrl/br/phone'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  DetailHeader,
  GroupedList,
  GroupedListItem,
  Main,
  Typography,
} from '@cbrl/design'
import { Cake, IdCard, Mail, MapPin, Pencil, Phone } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import {
  type CustomerProfile,
  formatAddressLines,
  formatCustomerCpf,
} from '../core/customer-profile'
import { CustomerDialog } from './CustomerDialog'

const NOT_INFORMED = 'Não informado'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

function formatBirthDate(
  birthDate: string | null,
  today: Date,
): { date: string; age: string } | null {
  if (!birthDate) return null
  const [year, month, day] = birthDate.split('-').map(Number)
  if (!year || !month || !day) return null
  const hadBirthday =
    today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day)
  const age = today.getFullYear() - year - (hadBirthday ? 0 : 1)
  const date = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`
  return { date, age: `${age} anos` }
}

function sinceLabel(createdAt: string): string {
  const date = new Date(createdAt)
  return `Cliente desde ${date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`
}

function ProfileRow({
  icon,
  label,
  value,
  description,
  onEdit,
}: {
  icon: React.ReactNode
  label: string
  value: string | null
  description?: string
  onEdit?: () => void
}) {
  const missing = value === null
  return (
    <GroupedListItem
      icon={icon}
      description={description}
      value={value ?? NOT_INFORMED}
      onClick={missing ? onEdit : undefined}
      accessory={missing && onEdit ? 'chevron' : undefined}
    >
      {label}
    </GroupedListItem>
  )
}

export function CustomerDetail({
  customer,
  profile,
}: {
  customer: Customer
  profile: CustomerProfile
}) {
  const [editing, setEditing] = useState(false)
  const editable = !customer.hasAccount
  const edit = editable ? () => setEditing(true) : undefined
  const addressLines = formatAddressLines(profile.address)
  const birth = formatBirthDate(customer.birthDate, new Date())
  const cpf = formatCustomerCpf(profile.taxId)

  return (
    <Main width="narrow">
      <DetailHeader
        title={customer.name}
        parents={[
          {
            label: 'Clientes',
            href: '/customers',
            render: (children) => <Link href="/customers">{children}</Link>,
          },
        ]}
        actions={
          <>
            <WhatsappAction phone={customer.mobile} label={`WhatsApp de ${customer.name}`} />
            {editable ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil />
                Editar
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex items-center gap-4 py-6">
        <Avatar size="lg">
          {customer.avatarUrl ? <AvatarImage src={customer.avatarUrl} alt="" /> : null}
          <AvatarFallback colorSeed={customer.id}>{initials(customer.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 space-y-1">
          <Typography variant="pageTitle" className="truncate">
            {customer.name}
          </Typography>
          <div className="text-muted-foreground text-ui flex flex-wrap items-center gap-2">
            <span>{sinceLabel(customer.createdAt)}</span>
            {customer.hasAccount ? <Badge variant="secondary">Tem conta no Oilio</Badge> : null}
          </div>
        </div>
      </div>

      <div className="space-y-6 pb-10">
        <GroupedList title="Contato">
          <ProfileRow
            icon={<Phone />}
            label="WhatsApp"
            value={formatBrazilPhone(customer.mobile)}
          />
          <ProfileRow icon={<Mail />} label="E-mail" value={profile.email} onEdit={edit} />
        </GroupedList>

        <GroupedList title="Dados pessoais">
          <ProfileRow
            icon={<Cake />}
            label="Nascimento"
            value={birth?.date ?? null}
            description={birth?.age}
            onEdit={edit}
          />
          <ProfileRow icon={<IdCard />} label="CPF" value={cpf} onEdit={edit} />
        </GroupedList>

        <GroupedList
          title="Endereço"
          footer={
            customer.hasAccount
              ? 'Este cliente mantém os próprios dados pela conta dele.'
              : undefined
          }
        >
          {addressLines[0] ? (
            <GroupedListItem
              icon={<MapPin />}
              description={addressLines.length > 1 ? addressLines.slice(1).join(' · ') : undefined}
            >
              {addressLines[0]}
            </GroupedListItem>
          ) : (
            <ProfileRow icon={<MapPin />} label="Endereço" value={null} onEdit={edit} />
          )}
        </GroupedList>
      </div>

      {editing ? (
        <CustomerDialog
          open
          customer={customer}
          profile={profile}
          onOpenChange={(open) => {
            if (!open) setEditing(false)
          }}
        />
      ) : null}
    </Main>
  )
}
