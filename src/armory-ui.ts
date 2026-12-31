import {
  WEAPONS,
  WEAPON_CATEGORY_LABELS,
  type WeaponCategory,
} from './weapon-catalog'
import { MATCH_ITEMS } from './match-items'
import { armoryIconUrl } from './armory-icons'
import './armory-icons.css'

type Group =
  WeaponCategory | 'equipment' | 'grenades' | 'quick'
export type ArmoryState = {
  team: 0 | 1
  mode: 'match' | 'training' | 'tdm'
  money: number
  ownedItems?: readonly string[]
  utilityInventory?: Readonly<Partial<Record<string, number>>>
}
type Item = {
  id: string
  name: string
  price: number
  team: 'ct' | 't' | 'both'
  category: string
}
const items: readonly Item[] = [
  ...WEAPONS,
  ...MATCH_ITEMS,
]
const names: Record<Group, string> = {
  ...WEAPON_CATEGORY_LABELS,
  quick: 'Быстрый выбор',
  grenades: 'Гранаты',
  equipment: 'Экипировка',
}
const groups: Group[] = [
  'quick',
  'pistols',
  'smgs',
  'rifles',
  'snipers',
  'shotguns',
  'machineguns',
  'knives',
  'grenades',
  'equipment',
]
const info: Partial<Record<string, string>> = {
  kit: 'Для CT · обезвреживание за 5 с',
  helmet: 'Защита головы',
  vest: 'Защита корпуса',
  ammo: 'Запас патронов',
  flash: 'Световой эффект',
  he: 'Урон по области',
  smoke: 'Дымовая завеса',
  molotov: 'Огненная зона T',
  incendiary: 'Огненная зона CT',
  'fake-flash': 'Без вспышки и урона',
  scout: 'Бюджетная винтовка с прицелом',
  g3sg1: 'Автоматическая винтовка с прицелом',
  awp: 'Тяжёлая винтовка с прицелом',
}
const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  txt?: string,
) => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (txt !== undefined) node.textContent = txt
  return node
}
export class ArmoryPanel {
  private active: Group = 'quick'
  private tag = ''
  private dialog = document.querySelector<HTMLDialogElement>('#qasr-buy')!
  private tabs = document.getElementById('armory-tabs')!
  private grid = document.getElementById('armory-grid')!
  private latest: ArmoryState | null = null
  constructor(private buy: (id: string) => void) {}
  open(state: ArmoryState) {
    this.active = 'quick'
    this.tag = ''
    this.refresh(state)
    this.dialog.showModal()
    const close = document.getElementById('buy-close') as HTMLButtonElement
    close.focus({ preventScroll: true })
  }
  refresh(state: ArmoryState) {
    this.latest = state
    const free = state.mode !== 'match'
    const tag = [
      this.active,
      state.team,
      state.mode,
      state.money,
      state.ownedItems?.join(','),
      ...Object.entries(state.utilityInventory ?? {}).flat(),
    ].join('|')
    if (tag === this.tag) return
    this.tag = tag
    document.getElementById('buy-money')!.textContent = free
      ? 'БЕЗ ОПЛАТЫ'
      : '$' + state.money.toLocaleString('ru-RU')
    document.getElementById('armory-context')!.textContent =
      (state.team === 0 ? 'CT / СПЕЦНАЗ' : 'T / ТЕРРОРИСТЫ') +
      ' · ' +
      (free ? 'СВОБОДНЫЙ АРСЕНАЛ' : 'ЗАКУПКА РАУНДА')
    document.getElementById('armory-help')!.textContent = free
      ? 'Выбор бесплатный. Баланс профиля не меняется.'
      : 'Цены в долларах матча. При покупке оружие занимает свой слот.'
    const groupList = groups.filter((g) => !(free && g === 'equipment'))
    if (!groupList.includes(this.active)) this.active = 'quick'
    // Retain navigation nodes on category changes: preserve focus and scroll.
    if (this.tabs.dataset.groups !== groupList.join('/')) {
      this.tabs.dataset.groups = groupList.join('/')
      this.tabs.replaceChildren(
        ...groupList.map((group, i) => {
          const b = element('button', 'armory-tab')
          b.type = 'button'
          b.dataset.group = group
          b.id = 'shop-cat-' + group
          const number = element(
            'span',
            'armory-tab-index',
            String(i + 1).padStart(2, '0'),
          )
          number.setAttribute('aria-hidden', 'true')
          b.append(number, element('strong', '', names[group]))
          b.onclick = () => {
            if (!this.latest) return
            this.active = group
            this.refresh(this.latest)
            this.grid.scrollTop = 0
          }
          return b
        }),
      )
    }
    for (const b of this.tabs.querySelectorAll('button')) {
      const selected = b.dataset.group === this.active
      b.classList.toggle('selected', selected)
      b.setAttribute('aria-pressed', String(selected))
    }
    const allowed = items.filter(
      (d) => d.team === 'both' || d.team === (state.team === 0 ? 'ct' : 't'),
    )
    const rifle = state.team === 1 ? 'ak47' : free ? 'm4' : 'famas'
    const recommended = free
      ? [rifle, 'deagle', 'scout', 'flash']
      : [rifle, 'helmet', 'vest', 'ammo']
    const shown =
      this.active === 'quick'
        ? recommended
            .map((id) => allowed.find((d) => d.id === id))
            .filter((v): v is Item => !!v)
        : allowed
            .filter((d) => d.category === this.active)
            .sort((a, b) => a.price - b.price)
    document.getElementById('armory-title')!.textContent = names[this.active]
    document.getElementById('armory-count')!.textContent =
      String(shown.length).padStart(2, '0') + ' ПОЗ.'
    const owned = state.ownedItems ?? []
    this.grid.replaceChildren(
      ...shown.map((d) => {
        const inBag = (state.utilityInventory?.[d.id] ?? 0) > 0
        const standard = d.category === 'knives'
        const bought = standard || (free ? inBag : owned.includes(d.id) || inBag)
        const poor = !free && state.money < d.price
        const b = element('button', 'armory-card')
        b.type = 'button'
        b.dataset.buy = d.id
        b.id =
          this.active === 'quick' && d.id === recommended[0]
            ? 'buy-rifle'
            : 'buy-' + d.id
        b.disabled = bought || poor
        const side = d.team === 'both' ? 'ОБЕ СТОРОНЫ' : d.team.toUpperCase()
        const top = element('span', 'armory-card-top')
        top.append(
          element('span', 'armory-side', side),
          element(
            'span',
            'armory-price',
            standard ? 'ШТАТНЫЙ' : free ? 'БЕСПЛАТНО' : '$' + d.price.toLocaleString('ru-RU'),
          ),
        )
        const meta = element(
          'small',
          'armory-detail',
          info[d.id] ?? names[d.category as Group] ?? '',
        )
        const foot = element(
          'span',
          'armory-card-foot',
          bought
            ? '✓ В снаряжении'
            : poor
              ? 'Недостаточно $'
              : free
                ? 'Выбрать  →'
                : 'Купить  →',
        )
        b.append(top)
        const icon = armoryIconUrl(d.id)
        if (icon) {
          const art = element('span', 'armory-card-art')
          const img = element('img')
          img.alt = ''
          img.width = 256
          img.height = 128
          img.draggable = false
          img.decoding = 'async'
          img.onerror = () => { art.hidden = true }
          img.src = icon
          art.append(img)
          b.append(art)
        }
        b.append(element('strong', 'armory-item-name', d.name), meta, foot)
        b.setAttribute(
          'aria-label',
          [
            d.name,
            free ? 'бесплатно' : d.price + ' долларов',
            foot.textContent,
          ].join(' · '),
        )
        b.onclick = () => {
          if (!b.disabled) this.buy(d.id)
        }
        return b
      }),
    )
  }
}
