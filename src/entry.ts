import { Controls, el } from './input'
import { QasrUI, type QasrTeam } from './qasr-ui'
import { mountProfileHub } from './profile-hub'
import {
  QASR_BOUNDS,
  QASR_ZONES,
  QASR_SOLIDS,
  QASR_WALKWAYS,
} from './qasr-layout'

async function boot() {
  const params = new URLSearchParams(location.search)
  const requestedMode = params.get('mode')
  const mode =
    requestedMode === 'match' || requestedMode === 'tdm'
      ? requestedMode
      : 'training'
  const startOnHome =
    requestedMode !== 'match' &&
    requestedMode !== 'tdm' &&
    requestedMode !== 'training'
  const selectedTeam: QasrTeam =
    params.get('team') === 't' || params.get('team') === '1' ? 1 : 0
  const canvas = el('game') as HTMLCanvasElement
  const control = new Controls(canvas)
  if (mode !== 'training' || params.has('team'))
    (el('team') as HTMLSelectElement).selectedIndex = selectedTeam
  const uiTeam: QasrTeam =
    mode !== 'training' || params.has('team')
      ? selectedTeam
      : control.team === 1
        ? 1
        : 0
  const ui = new QasrUI({
    mode,
    team: uiTeam,
    startOnHome,
    start(mode, team) {
      const url = new URL(location.href)
      url.searchParams.set('mode', mode)
      url.searchParams.set('team', team === 0 ? 'ct' : 't')
      location.assign(url)
    },
    control,
    bounds: QASR_BOUNDS,
    zones: QASR_ZONES,
    solids: QASR_SOLIDS,
    walkways: QASR_WALKWAYS,
  })
  // The lobby is a separate document. Leave GPU allocation, the GLB and
  // physics initialization to the page that actually starts a match.
  if (startOnHome) {
    mountProfileHub()
    el('loading').remove()
    return
  }
  const { play } = await import('./main')
  await play({ mode, selectedTeam, canvas, control, ui })
}
boot().catch((error) => {
  console.error(error)
  document.body.insertAdjacentText('beforeend', String(error))
  el('loading')?.replaceChildren('Ошибка запуска · ' + error)
})
