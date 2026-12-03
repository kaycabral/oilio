import type { Locator, Page } from '@playwright/test'

export class MemberOperationsPage {
  constructor(private readonly page: Page) {}

  async gotoList(): Promise<void> {
    const url = '/orders#settings/team'
    if (this.page.url().endsWith(url)) await this.page.reload()
    else await this.page.goto(url)
  }

  async gotoByUserId(userId: string): Promise<void> {
    await this.page.goto(`/team/${userId}`)
  }

  async gotoById(memberOperationId: string): Promise<void> {
    await this.gotoByUserId(`e2e-prof-user-${memberOperationId}`)
  }

  memberRow(name: string): Locator {
    return this.page
      .getByRole('list', { name: 'Membros' })
      .getByRole('listitem')
      .filter({ hasText: name })
  }

  editButton(name: string): Locator {
    return this.page.getByRole('button', { name: `Editar ${name}`, exact: true })
  }

  async openMember(name: string): Promise<Locator> {
    await this.gotoList()
    await this.editButton(name).click()
    const dialog = this.page.getByRole('dialog', { name, exact: true })
    await dialog.waitFor()
    return dialog
  }

  dialog(): Locator {
    return this.page.getByRole('dialog').last()
  }

  dialogTitle(): Locator {
    return this.dialog().getByRole('heading').first()
  }

  dialogWhatsapp(): Locator {
    return this.dialog().getByText(/^(\(\d{2}\) \d{5}-\d{4}|Sem WhatsApp cadastrado)$/)
  }

  roleRadio(label: 'Profissional' | 'Recepção' | 'Gerente'): Locator {
    return this.dialog().getByRole('radio', { name: new RegExp(`^${label}`) })
  }

  incompleteBadge(name: string): Locator {
    return this.memberRow(name).getByText('Cadastro incompleto', { exact: true })
  }

  serviceCheckbox(name: string): Locator {
    return this.dialog().getByRole('checkbox', { name, exact: true })
  }

  saveButton(): Locator {
    return this.dialog().getByRole('button', { name: 'Salvar', exact: true })
  }

  async confirm(action: 'Suspender' | 'Reativar' | 'Remover'): Promise<void> {
    await this.page
      .getByRole('alertdialog')
      .getByRole('button', { name: action, exact: true })
      .click()
  }

  async removeMember(name: string): Promise<void> {
    const dialog = await this.openMember(name)
    await dialog.getByRole('button', { name: 'Remover da equipe', exact: true }).click()
    await this.confirm('Remover')
  }
}
