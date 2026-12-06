import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Robot, RobotModelType } from './api/types'
import { createFakeApi, deferred } from './test/fakeApi'
import { jsonResponse, makeRobot } from './test/fixtures'

const rover = makeRobot({ id: 1, name: 'Rover', model: 'RX-1', modelType: 'A', isOnline: true, operatingTemperature: 20 })
const walker = makeRobot({ id: 2, name: 'Walker', model: 'BP-2', modelType: 'B', isOnline: false, operatingTemperature: 30 })

let api: ReturnType<typeof createFakeApi>

function setup(initial: Robot[] = [rover, walker]) {
  api = createFakeApi(initial)
  vi.stubGlobal('fetch', vi.fn(api.fetch))
  render(<App />)
}

beforeEach(() => {
  vi.unstubAllGlobals()
})

const card = (name: string) => screen.getByRole('article', { name })
const findCard = (name: string) => screen.findByRole('article', { name })
const dialog = (name: string) => screen.getByRole('dialog', { name })
const switchFor = (name: string) => screen.getByRole('switch', { name: `Online status for ${name}` })
const isPending = (name: string) => switchFor(name).getAttribute('aria-disabled') === 'true'
const visualIn = (element: HTMLElement) => element.querySelector('svg[data-model]')!

function summaryValue(label: 'Total' | 'Online' | 'Offline') {
  const summary = screen.getByRole('region', { name: 'Fleet summary' })
  return within(summary).getByText(label).nextSibling?.textContent
}

function problem(status: number, title: string, errors?: Record<string, string[]>) {
  return () => jsonResponse({ title, status, ...(errors ? { errors } : {}) }, status)
}

async function fillForm(form: HTMLElement, values: { name?: string; model?: RobotModelType; temp?: string }) {
  const user = userEvent.setup()
  if (values.name !== undefined) {
    await user.clear(within(form).getByLabelText(/^name$/i))
    if (values.name) await user.type(within(form).getByLabelText(/^name$/i), values.name)
  }
  if (values.model) await user.selectOptions(within(form).getByLabelText(/^model$/i), values.model)
  if (values.temp !== undefined) {
    await user.clear(within(form).getByLabelText(/operating temperature/i))
    if (values.temp) await user.type(within(form).getByLabelText(/operating temperature/i), values.temp)
  }
}

describe('App create flow', () => {
  it('opens Add dialog, POSTs the typed body without isOnline, reloads the list and closes the dialog', async () => {
    setup()
    await findCard('Rover')
    expect(api.callsTo('GET')).toHaveLength(1)

    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    const form = dialog('Add robot')
    await fillForm(form, { name: 'Gripper', model: 'C', temp: '-50' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))

    expect(await findCard('Gripper')).toBeTruthy()
    const posts = api.callsTo('POST', '/api/robots')
    expect(posts).toHaveLength(1)
    expect(posts[0].body).toEqual({ name: 'Gripper', model: 'Model C', modelType: 'C', operatingTemperature: -50 })
    expect(within(card('Gripper')).getByText('Model C')).toBeTruthy()
    expect(api.callsTo('GET')).toHaveLength(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(summaryValue('Total')).toBe('3')
  })

  it('"Add your first robot" on an empty fleet opens the create dialog', async () => {
    setup([])
    await userEvent.click(await screen.findByRole('button', { name: 'Add your first robot' }))
    expect(dialog('Add robot')).toBeTruthy()
  })

  it('Cancel closes the Add dialog without any POST', async () => {
    setup()
    await findCard('Rover')
    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    await userEvent.click(within(dialog('Add robot')).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.callsTo('POST')).toHaveLength(0)
  })

  it('server 400 shows field errors, puts unknown-field errors in the top alert, and keeps the dialog open', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce(
      'POST',
      '/api/robots',
      problem(400, 'One or more validation errors occurred.', {
        Name: ['Name already taken.'],
        '$.operatingTemperature': ['Temperature could not be parsed.'],
        SerialNumber: ['Serial number is required.'],
        $: ['The JSON payload is malformed.'],
      }),
    )

    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    const form = dialog('Add robot')
    await fillForm(form, { name: 'Rover', temp: '10' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))

    // Dialog still open, field errors rendered next to their inputs.
    expect(dialog('Add robot')).toBeTruthy()
    expect(within(form).getByText('Name already taken.')).toBeTruthy()
    expect(within(form).getByText('Temperature could not be parsed.')).toBeTruthy()
    expect(within(form).getByLabelText(/^name$/i).getAttribute('aria-invalid')).toBe('true')
    expect(within(form).getByLabelText(/operating temperature/i).getAttribute('aria-invalid')).toBe('true')

    // Errors for fields the form does not have go to the top alert.
    const alert = within(form).getByRole('alert').textContent ?? ''
    expect(alert).toContain('One or more validation errors occurred.')
    expect(alert).toContain('Serial number is required.')
    expect(alert).toContain('The JSON payload is malformed.')
    expect(alert).not.toContain('Name already taken.')

    // No reload after a failed create; submit button is usable again.
    expect(api.callsTo('GET')).toHaveLength(1)
    expect((within(form).getByRole('button', { name: 'Add robot' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('server 400 errors keyed Model or ModelType are shown on the Model dropdown', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce(
      'POST',
      '/api/robots',
      problem(400, 'One or more validation errors occurred.', {
        Model: ['The Model field is required.'],
        ModelType: ['The value is not valid.'],
      }),
    )

    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    const form = dialog('Add robot')
    await fillForm(form, { name: 'Gripper', model: 'B', temp: '10' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))

    const select = within(form).getByLabelText(/^model$/i)
    expect(select.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(select.getAttribute('aria-describedby')!)?.textContent).toBe(
      'The Model field is required. The value is not valid.',
    )
    expect(within(form).getByRole('alert').textContent).toBe('One or more validation errors occurred.')
  })

  it('resubmitting after a server 400 clears the old errors and succeeds', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('POST', '/api/robots', problem(400, 'Invalid.', { Name: ['Name already taken.'] }))

    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    const form = dialog('Add robot')
    await fillForm(form, { name: 'Rover', temp: '10' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))
    expect(within(form).getByText('Name already taken.')).toBeTruthy()

    await fillForm(form, { name: 'Rover Two' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))

    expect(await findCard('Rover Two')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.callsTo('POST')).toHaveLength(2)
  })

  it('a network failure on create shows a message and keeps the dialog open', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('POST', '/api/robots', () => Promise.reject(new TypeError('Failed to fetch')))

    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    const form = dialog('Add robot')
    await fillForm(form, { name: 'Gripper', temp: '0' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))

    expect(within(form).getByRole('alert').textContent).toContain('Unable to reach the server')
    expect(dialog('Add robot')).toBeTruthy()
  })
})

describe('App edit flow', () => {
  it('prefills the form, PUTs name/model/modelType/temperature (no isOnline), and reloads', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Walker' }))
    const form = dialog('Edit Walker')

    expect((within(form).getByLabelText(/^name$/i) as HTMLInputElement).value).toBe('Walker')
    expect((within(form).getByLabelText(/^model$/i) as HTMLSelectElement).value).toBe('B')
    expect(within(form).queryByLabelText(/^type$/i)).toBeNull()
    expect((within(form).getByLabelText(/operating temperature/i) as HTMLInputElement).value).toBe('30')
    expect(within(form).queryByLabelText(/^online$/i)).toBeNull()

    await fillForm(form, { name: 'Walker Mk2', model: 'C', temp: '200' })
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await findCard('Walker Mk2')).toBeTruthy()
    const puts = api.callsTo('PUT', '/api/robots/2')
    expect(puts).toHaveLength(1)
    expect(puts[0].body).toEqual({
      name: 'Walker Mk2',
      model: 'Model C',
      modelType: 'C',
      operatingTemperature: 200,
    })
    expect(api.callsTo('GET')).toHaveLength(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('article', { name: 'Walker' })).toBeNull()
    // Online status is unchanged by an edit.
    expect(switchFor('Walker Mk2').getAttribute('aria-checked')).toBe('false')
    expect(summaryValue('Online')).toBe('1')
  })

  it('a 404 on update reloads the list (robot deleted elsewhere) and shows the error in the dialog', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Rover' }))
    api.setRobots([walker]) // someone else deleted Rover

    const form = dialog('Edit Rover')
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(within(form).getByRole('alert').textContent).toContain('Not Found')
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Rover' })).toBeNull())
    expect(api.callsTo('GET')).toHaveLength(2)
  })

  it('a 500 on update does not reload', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Rover' }))
    api.respondOnce('PUT', '/api/robots/1', problem(500, 'Server error'))

    const form = dialog('Edit Rover')
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(within(form).getByRole('alert').textContent).toContain('Server error')
    expect(api.callsTo('GET')).toHaveLength(1)
  })
})

describe('App delete flow', () => {
  it('Cancel in the confirm dialog makes no DELETE request and keeps the robot', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    await userEvent.click(within(dialog('Delete Rover?')).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.callsTo('DELETE')).toHaveLength(0)
    expect(card('Rover')).toBeTruthy()
  })

  it('Escape (dialog close event) cancels the delete without a request', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    const confirm = dialog('Delete Rover?') as HTMLDialogElement
    // jsdom has no native Escape handling for <dialog>; the browser fires "close".
    confirm.close()

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.callsTo('DELETE')).toHaveLength(0)
  })

  it('Escape (native cancel) is blocked while the DELETE is in flight; the error stays visible', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    const gate = deferred<Response>()
    api.respondOnce('DELETE', '/api/robots/1', () => gate.promise)

    const confirm = dialog('Delete Rover?') as HTMLDialogElement
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
    const cancel = new Event('cancel', { cancelable: true })
    confirm.dispatchEvent(cancel)
    expect(cancel.defaultPrevented).toBe(true)

    gate.resolve(jsonResponse({ title: 'Server error', status: 500 }, 500))
    expect(await within(confirm).findByRole('alert')).toBeTruthy()
    expect(within(confirm).getByRole('alert').textContent).toContain('Server error')
    expect(confirm.open).toBe(true)
  })

  it('a 404 on delete reloads the list and shows the error in the confirm dialog', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    api.setRobots([walker])

    const confirm = dialog('Delete Rover?')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))

    expect(api.callsTo('DELETE', '/api/robots/1')).toHaveLength(1)
    expect(within(confirm).getByRole('alert').textContent).toContain('Not Found')
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Rover' })).toBeNull())
    expect(api.callsTo('GET')).toHaveLength(2)
  })

  it('a 500 on delete keeps the robot, shows the error, and re-enables the buttons', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    api.respondOnce('DELETE', '/api/robots/1', problem(500, 'Server error'))

    const confirm = dialog('Delete Rover?')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))

    expect(within(confirm).getByRole('alert').textContent).toContain('Server error')
    expect((within(confirm).getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled).toBe(false)
    expect(card('Rover')).toBeTruthy()
    expect(api.callsTo('GET')).toHaveLength(1)
  })

  it('deleting the last robot shows the empty state and zero counts', async () => {
    setup([rover])
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    await userEvent.click(within(dialog('Delete Rover?')).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('No robots yet.')).toBeTruthy()
    expect(summaryValue('Total')).toBe('0')
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})

describe('App status toggle', () => {
  it('a rapid double-click while the PATCH is pending sends only one PATCH', async () => {
    setup()
    await findCard('Rover')
    const gate = deferred<Response>()
    api.respondOnce('PATCH', '/api/robots/1/status', () => gate.promise)

    await userEvent.dblClick(switchFor('Rover'))

    expect(api.callsTo('PATCH')).toHaveLength(1)
    expect(api.callsTo('PATCH')[0].body).toEqual({ isOnline: false })
    expect(isPending('Rover')).toBe(true)
    // aria-disabled (not native disabled) keeps the focused switch focused.
    expect((switchFor('Rover') as HTMLButtonElement).disabled).toBe(false)
    expect(document.activeElement).toBe(switchFor('Rover'))
    expect(card('Rover').getAttribute('aria-busy')).toBe('true')

    gate.resolve(new Response(null, { status: 204 }))
    await waitFor(() => expect(isPending('Rover')).toBe(false))
    expect(switchFor('Rover').getAttribute('aria-checked')).toBe('false')
    expect(card('Rover').getAttribute('aria-busy')).toBeNull()
  })

  it('applies the change optimistically before the server answers', async () => {
    setup()
    await findCard('Rover')
    const gate = deferred<Response>()
    api.respondOnce('PATCH', '/api/robots/1/status', () => gate.promise)

    await userEvent.click(switchFor('Rover'))
    expect(switchFor('Rover').getAttribute('aria-checked')).toBe('false')
    expect(within(card('Rover')).getByText('Offline')).toBeTruthy()

    gate.resolve(new Response(null, { status: 204 }))
    await waitFor(() => expect(isPending('Rover')).toBe(false))
  })

  it('failure rolls back the switch and shows the action error banner, which can be dismissed', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('PATCH', '/api/robots/1/status', problem(500, 'Controller fault'))

    await userEvent.click(switchFor('Rover'))

    const banner = await screen.findByText('Could not set Rover offline: Controller fault')
    expect(switchFor('Rover').getAttribute('aria-checked')).toBe('true')
    expect(within(card('Rover')).getByText('Online')).toBeTruthy()
    expect(summaryValue('Online')).toBe('1')
    expect(api.callsTo('GET')).toHaveLength(1) // non-404 does not resync

    const alert = banner.closest('[role="alert"]') as HTMLElement
    await userEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/Could not set Rover/)).toBeNull()
  })

  it('a 404 on toggle rolls back, shows the banner and reloads the list', async () => {
    setup()
    await findCard('Rover')
    api.setRobots([walker])

    await userEvent.click(switchFor('Rover'))

    expect(await screen.findByText(/Could not set Rover offline/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Rover' })).toBeNull())
    expect(api.callsTo('GET')).toHaveLength(2)
    expect(summaryValue('Total')).toBe('1')
  })

  it('a successful toggle clears a previous action error', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('PATCH', '/api/robots/1/status', problem(500, 'Controller fault'))
    await userEvent.click(switchFor('Rover'))
    await screen.findByText(/Could not set Rover/)

    await userEvent.click(switchFor('Walker'))
    await waitFor(() => expect(screen.queryByText(/Could not set Rover/)).toBeNull())
    expect(switchFor('Walker').getAttribute('aria-checked')).toBe('true')
  })
})

describe('App filters and counts', () => {
  const fleet = [
    rover,
    walker,
    makeRobot({ id: 3, name: 'Arm', modelType: 'C', isOnline: true }),
    makeRobot({ id: 4, name: 'Drone', modelType: 'A', isOnline: true }),
  ]

  it('shows correct counts on each tab and in the summary', async () => {
    setup(fleet)
    await findCard('Rover')

    expect(screen.getByRole('tab', { name: 'All (4)' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Online (3)' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Offline (1)' })).toBeTruthy()
    expect(summaryValue('Total')).toBe('4')
    expect(summaryValue('Online')).toBe('3')
    expect(summaryValue('Offline')).toBe('1')
    expect(screen.getAllByRole('article')).toHaveLength(4)

    await userEvent.click(screen.getByRole('tab', { name: /^online/i }))
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-labelledby'))).toEqual([
      'robot-1-name',
      'robot-3-name',
      'robot-4-name',
    ])
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('filter-tab-online')
  })

  it('toggling a robot updates tab and summary counts', async () => {
    setup(fleet)
    await findCard('Rover')

    await userEvent.click(switchFor('Walker'))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Online (4)' })).toBeTruthy())
    expect(screen.getByRole('tab', { name: 'Offline (0)' })).toBeTruthy()
    expect(summaryValue('Offline')).toBe('0')
  })

  it('toggling a robot offline while on the Online tab removes it from view', async () => {
    setup(fleet)
    await findCard('Rover')
    await userEvent.click(screen.getByRole('tab', { name: /^online/i }))

    await userEvent.click(switchFor('Rover'))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Rover' })).toBeNull())
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getByRole('tab', { name: 'Online (2)' })).toBeTruthy()
  })

  it('keeps keyboard focus when a toggled card leaves the filtered tab (moves to the next card switch)', async () => {
    setup(fleet)
    await findCard('Rover')
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: /^online/i }))

    switchFor('Rover').focus()
    await user.keyboard(' ')
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Rover' })).toBeNull())
    expect(document.activeElement).toBe(switchFor('Arm'))

    // The last card in the list falls back to the previous one.
    await waitFor(() => expect(api.robots.find((r) => r.id === 1)?.isOnline).toBe(false))
    switchFor('Drone').focus()
    await user.keyboard(' ')
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Drone' })).toBeNull())
    expect(document.activeElement).toBe(switchFor('Arm'))
  })

  it('moves focus to the tab panel when the last card leaves the filtered tab', async () => {
    setup([rover, walker])
    await findCard('Rover')
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: /^online/i }))

    switchFor('Rover').focus()
    await user.keyboard(' ')
    expect(await screen.findByText('No online robots.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('tabpanel'))
  })

  it('shows an empty-filter message when no robots match', async () => {
    setup([rover])
    await findCard('Rover')

    await userEvent.click(screen.getByRole('tab', { name: /^offline/i }))
    expect(screen.getByText('No offline robots.')).toBeTruthy()
    expect(screen.queryAllByRole('article')).toHaveLength(0)
    expect(screen.getByRole('tab', { name: 'Offline (0)' })).toBeTruthy()
  })

  it('the last online robot going offline on the Online tab shows the empty-filter message', async () => {
    setup([rover, walker])
    await findCard('Rover')
    await userEvent.click(screen.getByRole('tab', { name: /^online/i }))

    await userEvent.click(switchFor('Rover'))
    expect(await screen.findByText('No online robots.')).toBeTruthy()
  })

  it('arrow keys move between tabs (Home/End wrap)', async () => {
    setup(fleet)
    await findCard('Rover')
    const user = userEvent.setup()

    screen.getByRole('tab', { name: /^all/i }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: /^offline/i }).getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: /^offline/i }))
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: /^all/i }).getAttribute('aria-selected')).toBe('true')
    await user.keyboard('{End}')
    expect(screen.getByRole('tab', { name: /^offline/i }).getAttribute('aria-selected')).toBe('true')
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: /^all/i }).getAttribute('aria-selected')).toBe('true')
  })
})

describe('App refresh', () => {
  it('a refresh failure keeps the list and shows the banner; Retry recovers', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('GET', '/api/robots', problem(503, 'Database offline'))

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))

    expect(await screen.findByText('Refresh failed: Database offline')).toBeTruthy()
    expect(card('Rover')).toBeTruthy()
    expect(card('Walker')).toBeTruthy()
    expect(summaryValue('Total')).toBe('2')

    api.setRobots([rover])
    const banner = screen.getByText('Refresh failed: Database offline').closest('[role="alert"]') as HTMLElement
    await userEvent.click(within(banner).getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(screen.queryByText(/Refresh failed/)).toBeNull())
    expect(screen.queryByRole('article', { name: 'Walker' })).toBeNull()
  })

  it('the Refresh button is disabled while a refresh is in flight', async () => {
    setup()
    await findCard('Rover')
    const gate = deferred<Response>()
    api.respondOnce('GET', '/api/robots', () => gate.promise)

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    const busy = screen.getByRole('button', { name: 'Refreshing…' }) as HTMLButtonElement
    expect(busy.disabled).toBe(true)
    expect(card('Rover')).toBeTruthy()

    gate.resolve(jsonResponse([rover, walker]))
    expect(await screen.findByRole('button', { name: 'Refresh' })).toBeTruthy()
  })

  it('a slow earlier GET cannot overwrite a newer one', async () => {
    setup()
    await findCard('Rover')
    const slow = deferred<Response>()
    api.respondOnce('GET', '/api/robots', () => slow.promise)

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    // While the slow refresh is outstanding, a create triggers a newer reload.
    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    await userEvent.click(within(summary).getByRole('button', { name: 'Add robot' }))
    const form = dialog('Add robot')
    await fillForm(form, { name: 'Gripper', temp: '1' })
    await userEvent.click(within(form).getByRole('button', { name: 'Add robot' }))
    expect(await findCard('Gripper')).toBeTruthy()

    slow.resolve(jsonResponse([rover]))
    await new Promise((r) => setTimeout(r, 0))
    expect(card('Gripper')).toBeTruthy()
    expect(card('Walker')).toBeTruthy()
  })
})

describe('App with unexpected modelType from the API', () => {
  it('renders a robot with a missing modelType using the Model A visual without crashing', async () => {
    const legacy = { ...rover } as Partial<Robot>
    delete legacy.modelType
    setup([legacy as Robot])

    const legacyCard = await findCard('Rover')
    expect(visualIn(legacyCard).getAttribute('data-model')).toBe('A')
    expect(within(legacyCard).getByText('Online')).toBeTruthy()
  })

  it('renders a robot with an unknown modelType using the Model A visual without crashing', async () => {
    setup([makeRobot({ id: 9, name: 'Mystery', modelType: 'Z' as unknown as RobotModelType })])

    const mystery = await findCard('Mystery')
    expect(visualIn(mystery).getAttribute('data-model')).toBe('A')
    expect(within(mystery).getByText('Model A')).toBeTruthy()
  })

  it('does not show legacy model text on the card, and editing it saves model "Model A"', async () => {
    setup([makeRobot({ id: 7, name: 'Oldie', model: 'ARSSS-444', modelType: 'A', operatingTemperature: 12 })])

    const oldie = await findCard('Oldie')
    expect(within(oldie).queryByText(/ARSSS-444/)).toBeNull()
    expect(within(oldie).getByText('Model A')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Edit Oldie' }))
    const form = dialog('Edit Oldie')
    expect(within(form).queryByDisplayValue('ARSSS-444')).toBeNull()
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.callsTo('PUT', '/api/robots/7')[0].body).toEqual({
      name: 'Oldie',
      model: 'Model A',
      modelType: 'A',
      operatingTemperature: 12,
    })
    expect(within(card('Oldie')).getByText('Model A')).toBeTruthy()
  })

  it('editing a robot with a missing modelType defaults the model to A and saves', async () => {
    const legacy = { ...rover } as Partial<Robot>
    delete legacy.modelType
    setup([legacy as Robot])

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Rover' }))
    const form = dialog('Edit Rover')
    expect((within(form).getByLabelText(/^model$/i) as HTMLSelectElement).value).toBe('A')
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.callsTo('PUT', '/api/robots/1')[0].body).toMatchObject({ model: 'Model A', modelType: 'A' })
  })

  it('editing a robot with an unknown modelType defaults the model to A and saves', async () => {
    setup([makeRobot({ id: 9, name: 'Mystery', modelType: 'Z' as unknown as RobotModelType })])

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Mystery' }))
    const form = dialog('Edit Mystery')
    // The card shows Model A as the fallback, so the form should agree.
    expect((within(form).getByLabelText(/^model$/i) as HTMLSelectElement).value).toBe('A')
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.callsTo('PUT', '/api/robots/9')).toHaveLength(1)
    expect(api.callsTo('PUT', '/api/robots/9')[0].body).toMatchObject({ model: 'Model A', modelType: 'A' })
  })
})

describe('App accessibility basics', () => {
  it('each card has a switch whose aria-checked tracks status, plus a text badge', async () => {
    setup()
    await findCard('Rover')

    const roverSwitch = switchFor('Rover')
    expect(roverSwitch.tagName).toBe('BUTTON')
    expect(roverSwitch.getAttribute('aria-checked')).toBe('true')
    expect(switchFor('Walker').getAttribute('aria-checked')).toBe('false')

    // Status is conveyed by text, not only color.
    expect(within(card('Rover')).getByText('Online').className).toContain('badge')
    expect(within(card('Walker')).getByText('Offline').className).toContain('badge')

    await userEvent.click(roverSwitch)
    await waitFor(() => expect(isPending('Rover')).toBe(false))
    expect(switchFor('Rover').getAttribute('aria-checked')).toBe('false')
    expect(within(card('Rover')).getByText('Offline')).toBeTruthy()
    expect(within(card('Rover')).queryByText('Online')).toBeNull()
  })

  it('the switch can be toggled from the keyboard', async () => {
    setup()
    await findCard('Rover')
    const user = userEvent.setup()

    switchFor('Walker').focus()
    await user.keyboard(' ')
    await waitFor(() => expect(switchFor('Walker').getAttribute('aria-checked')).toBe('true'))
    expect(api.callsTo('PATCH', '/api/robots/2/status')[0].body).toEqual({ isOnline: true })
  })

  it('robot visuals are decorative; model and status are conveyed by card text', async () => {
    setup()
    const walkerCard = await findCard('Walker')
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    expect(visualIn(walkerCard).getAttribute('aria-hidden')).toBe('true')
    expect(visualIn(walkerCard).getAttribute('data-model')).toBe('B')
    expect(within(walkerCard).getByText('Model B')).toBeTruthy()
    expect(within(walkerCard).queryByText('BP-2')).toBeNull()
    expect(within(walkerCard).getByText('Offline')).toBeTruthy()
  })
})
