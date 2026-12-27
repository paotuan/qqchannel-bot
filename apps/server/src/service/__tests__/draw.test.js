import { cpSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it } from 'vitest'
import Mustache from 'mustache'

let dir, file, draw

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'draw-'))
  const source = fileURLToPath(new URL('../../plugins/io.paotuan.plugin.draw/', import.meta.url))
  for (const name of ['index.js', 'deck.js', 'convert.js', 'utils.js']) {
    cpSync(join(source, name), join(dir, name))
  }
  mkdirSync(join(dir, 'files', 'nested'), { recursive: true })
  file = join(dir, 'files', 'test.json')
  writeFileSync(file, JSON.stringify({ 牌堆A: ['旧牌'], reloadA: ['保留'] }))
  const plugin = createRequire(import.meta.url)(dir)({
    h: { transform: value => value, unescape: value => value },
    render: (template, args) => Mustache.render(template, args),
    getPreference: () => Object.fromEntries(plugin.preference.map(p => [p.key, p.defaultValue]))
  })
  const reply = plugin.customReply[0]
  draw = command => reply.handler({ userRole: 'user' }, command.match(new RegExp(reply.command)).groups)
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('reload 重新读取文件并重置抽取进度，reset 只重置内存中的牌堆', () => {
  expect(draw('draw reloadA')).toBe('保留')
  writeFileSync(file, JSON.stringify({ 牌堆A: ['新牌'] }))
  writeFileSync(join(dir, 'files', 'nested', 'extra.json'), JSON.stringify({ B: ['新增'] }))
  draw('draw reset')
  expect(draw('draw !牌堆A')).toBe('旧牌')
  expect(draw('draw reload')).toContain('重载成功')
  expect(draw('draw 牌堆A')).toBe('新牌')
  expect(draw('draw B')).toBe('新增')
  unlinkSync(file)
  draw('draw reload')
  expect(draw('draw 牌堆A')).toBe('找不到牌堆：牌堆A')
  expect(draw('draw list')).toBe('可用牌堆列表：\nB')
})

it.each(['{', JSON.stringify({ B: ['新牌'], C: [null] })])('重载失败时保留原牌堆和不放回抽取进度 %s', content => {
  draw('draw !牌堆A')
  writeFileSync(file, content)
  expect(draw('draw reload')).toContain('重载失败')
  expect(draw('draw 牌堆A')).toContain('为空')
  expect(draw('draw reloadA')).toBe('保留')
})
