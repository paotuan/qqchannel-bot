import { resolveRootDir } from '../utils'
import { YChannelState } from '@paotuan/types'
import { ChannelUnionId } from '../adapter/utils'
import fs from 'fs'
import { GlobalStore } from './index'

const CARD_DIR = resolveRootDir('cards')
const LINK_FILE_NAME = '/__link.json'

export function migrateCardLink(store: YChannelState, channelUnionId: ChannelUnionId) {
  const linkFilePath = `${CARD_DIR}${LINK_FILE_NAME}`
  if (!fs.existsSync(linkFilePath)) return false

  try {
    // channelUnionId => { userId => cardName }
    const str = fs.readFileSync(linkFilePath, 'utf8')
    const linkMap = JSON.parse(str) as Record<string, Record<string, string>>
    const channelId = channelUnionId.split('_').at(-1)!
    const legacyChannelId = channelUnionId.startsWith('qqguild_') && /^\d+$/.test(channelId) ? channelId : undefined
    const legacyLinks = linkMap[channelUnionId] ?? (legacyChannelId ? linkMap[legacyChannelId] : undefined)
    if (!legacyLinks) return false

    Object.assign(store.cardLinkMap, legacyLinks)
    return true
  } catch (e) {
    console.error('[Card] 迁移旧版人物卡关联数据出错', e)
    return false
  }
}

// 如果 linkMap 加载出来以后的 card 已经没了，就把关联关系也删掉
export function checkCardExist(store: YChannelState) {
  const linkMap = store.cardLinkMap
  if (linkMap) {
    const allCardMap = GlobalStore.Instance.globalState.cards ?? {} // 确保此处 card 已初始化好
    Object.keys(linkMap).forEach(userId => {
      const cardName = linkMap[userId]
      if (!allCardMap[cardName]) {
        delete linkMap[userId]
      }
    })
  }
}
