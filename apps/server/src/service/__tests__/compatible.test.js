import { expect, it } from 'vitest'
import createCompatible from '../../plugins/io.paotuan.plugin.compatible/index.js'

const compatible = createCompatible({})
const convertPrefix = compatible.hook.onReceiveCommand[0].handler

it.each([
  ['draw 牌堆A', 'draw 牌堆A'],
  ['DRAW牌堆A', 'draw牌堆A'],
  ['DrawH !DeckA', 'drawh !DeckA'],
  ['DRAW RESET DeckA', 'draw reset DeckA'],
  ['DRAW LIST', 'draw list'],
  ['R 1D100+dF', 'r 1d100+dF']
])('指令大小写兼容 %s → %s', (command, expected) => {
  const input = { command }
  const changed = convertPrefix(input)
  expect(input.command).toBe(expected)
  expect(changed).toBe(command !== expected)
})
