import { QASR_COSTS, QASR_RULES, type QasrTeam } from './qasr-match'
import { weaponAllowed, weaponById } from './weapon-catalog'

// The same lists drive the GLB bake, the TDM rotation and classic purchases.
const shared = [
  'mp5',
  'p90',
  'ump45',
  'mp7',
  'scout',
  'awp',
  'deagle',
  'p250',
  'usp',
]
export const botChoices = [
  ['famas', 'm4', 'm16', 'm4a1', ...shared],
  ['ak47', 'galil', 'akr12', 'mac10', ...shared],
] as const
const issued = weaponById('usp')!

export class BotShop {
  money: number = QASR_RULES.startMoney
  spent = 0
  hasKit = false
  gun = issued
  constructor(
    readonly team: QasrTeam,
    readonly slot: number,
  ) {}
  reset(round: number) {
    if (round === 1) this.money = QASR_RULES.startMoney
    this.spent = 0
    this.hasKit = false
    this.gun = issued
  }
  reward(winner: QasrTeam) {
    this.money = Math.min(
      QASR_RULES.maxMoney,
      this.money +
        (winner === this.team ? QASR_RULES.rewardWin : QASR_RULES.rewardLose),
    )
  }
  // With the match economy even consecutive wins cannot fund a new
  // rifle each round. Some roles explicitly skip purchases to afford optics.
  private preferences(round: number) {
    const ct = this.team === 0
    switch (this.slot) {
      case 0:
        return ct ? ['m4', 'famas', 'ump45'] : ['ak47', 'galil', 'mac10']
      case 1:
        if (round === 1) return ['p250']
        return round % 3 === 0 || round % 4 === 0 ? ['awp', 'scout'] : ['awp']
      case 2:
        return round % 2 === 0
          ? ['p90', 'mp7', 'mp5']
          : ['p90', 'mp7', 'ump45', 'p250']
      case 3:
        return [ct ? 'm16' : 'akr12']
      default:
        if (round === 1) return ct ? ['deagle'] : ['ak47', 'deagle']
        return ct
          ? ['m4a1', 'm4']
          : ['akr12', 'ak47', ...(round % 3 === 0 ? ['mac10'] : [])]
    }
  }
  buy(round: number, free = false) {
    if (this.spent) return this.gun
    const choices = botChoices[this.team]
    if (free) {
      // Rotate through the full list of paid weapons between lives.
      const id = choices[(this.slot * 3 + round) % (choices.length - 1)]
      this.gun = weaponById(id)!
      return this.gun
    }
    const kit =
      this.team === 0 &&
      this.slot === (round % 2 ? 2 : 4) &&
      this.money >= QASR_COSTS.kit + 300
    if (kit) this.spent += QASR_COSTS.kit
    this.hasKit = kit
    for (const id of this.preferences(round)) {
      const gun = weaponById(id)!
      if (
        !choices.includes(id) ||
        !weaponAllowed(gun, this.team) ||
        gun.price > this.money - this.spent
      )
        continue
      this.gun = gun
      this.spent += gun.price
      break
    }
    this.money -= this.spent
    return this.gun
  }
  drawSidearm() {
    this.gun = issued
    return this.gun
  }
}
