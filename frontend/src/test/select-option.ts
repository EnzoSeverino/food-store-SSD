import { screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

export async function chooseSelectOption(
  user: UserEvent,
  trigger: HTMLElement,
  optionLabel: string | RegExp,
): Promise<void> {
  await user.click(trigger)
  const listbox = await screen.findByRole('listbox')
  const option = within(listbox).getByRole('option', { name: optionLabel })
  await user.click(option)
}
