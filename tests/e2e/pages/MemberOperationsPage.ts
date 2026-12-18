import type { Locator, Page } from '@playwright/test'

export class MemberOperationsPage {
  private openName: string | null = null

  constructor(private readonly page: Page) {}

  async gotoList(): Promise<void> {
    const url = '/orders#settings/team'
    if (this.page.url().endsWith(url)) await this.page.reload()
    else await this.page.goto(url)
  }

  async openBlocks(name: string): Promise<Locator> {
    const member = await this.openMember(name)
    await member.getByRole('button', { name: 'Folgas e bloqueios', exact: true }).click()
    this.openName = null
    const blocks = this.page.getByRole('dialog', { name: 'Folgas e bloqueios', exact: true })
    await blocks.waitFor()
    return blocks
  }

  memberRow(name: string): Locator {
    return this.page
      .getByRole('list', { name: 'Membros' })
      .getByRole('listitem')
      .filter({ hasText: name })
  }

  actionsButton(name: string): Locator {
    return this.page.getByRole('button', { name: `Ações de ${name}`, exact: true })
  }

  async rowAction(
    name: string,
    item: 'Editar' | 'Suspender acesso' | 'Reativar acesso' | 'Remover da equipe',
  ): Promise<void> {
    await this.actionsButton(name).click()
    await this.page.getByRole('menuitem', { name: item, exact: true }).click()
  }

  async openMember(name: string): Promise<Locator> {
    await this.gotoList()
    await this.rowAction(name, 'Editar')
    this.openName = name
    const dialog = this.dialog()
    await dialog.waitFor()
    return dialog
  }

  dialog(): Locator {
    return this.openName === null
      ? this.page.getByRole('dialog').last()
      : this.page.getByRole('dialog', { name: this.openName, exact: true })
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

  multiSelect(label: 'Atende em' | 'Acesso às unidades' | 'Serviços'): Locator {
    return this.dialog().getByRole('combobox', { name: label, exact: true })
  }

  option(name: string): Locator {
    return this.page.getByRole('menuitemcheckbox', { name, exact: true })
  }

  async toggleOptions(
    label: 'Atende em' | 'Acesso às unidades' | 'Serviços',
    names: string[],
  ): Promise<void> {
    await this.multiSelect(label).click()
    for (const name of names) await this.option(name).click()
    await this.page.keyboard.press('Escape')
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
    await this.gotoList()
    await this.rowAction(name, 'Remover da equipe')
    await this.confirm('Remover')
  }
}
