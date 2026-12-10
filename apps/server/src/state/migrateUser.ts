import fs from 'fs'
import { GuildUnionId } from '../adapter/utils'
import { resolveRootDir } from '../utils'
import { IUser, YGuildState } from '@paotuan/types'
import { Platform } from '@paotuan/config'

const USER_DIR = resolveRootDir('user')

export function migrateUser(store: YGuildState, guildUnionId: GuildUnionId) {
  const filenameV2 = `${USER_DIR}/${guildUnionId}.json`
  const [platform, guildId] = guildUnionId.split('_') as [Platform, string]
  const filenameV1 = platform === 'qqguild' ? `${USER_DIR}/${guildId}.json` : undefined
  let filename = filenameV2
  if (!fs.existsSync(filename)) {
    if (!filenameV1 || !fs.existsSync(filenameV1)) return false
    filename = filenameV1
  }

  console.log('[User] 迁移旧版用户数据', filename)
  try {
    const str = fs.readFileSync(filename, 'utf8')
    const { list } = JSON.parse(str) as { list: any[] }
    const users = list.map(adapterUser)
    users.forEach(user => (store.users[user.id] = user))
    return true
  } catch (e) {
    console.error(`[Guild] ${filename} 用户列表解析失败`, e)
    return false
  }
}

function adapterUser(item: any): IUser {
  return {
    id: item.id,
    name: item.name || item.nick || item.username,
    avatar: item.avatar,
    isBot: item.isBot ?? item.bot,
    deleted: item.deleted
  }
}
