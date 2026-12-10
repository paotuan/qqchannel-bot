import { ChannelUnionId } from '../adapter/utils'
import { IChannelConfig } from '@paotuan/config'
import { ConfigProvider } from '@paotuan/dicecore'
import { cloneDeep, isEmpty } from 'lodash'
import { resolveRootDir } from '../utils'
import fs from 'fs'

type IChannelConfigWrapper = { current: IChannelConfig }

const CONFIG_DIR = resolveRootDir('config')

export function migrateConfig(configRef: IChannelConfigWrapper, channelUnionId: ChannelUnionId | 'default') {
  // LevelDB 数据已加载，只有缺少配置时才从旧文件迁移。
  if (configRef.current !== undefined) return
  if (!fs.existsSync(CONFIG_DIR)) return
  const configPath = `${CONFIG_DIR}/${channelUnionId}.json`
  const configPathV1 = (() => {
    if (channelUnionId.startsWith('qqguild_')) {
      const channelId = channelUnionId.split('_').at(-1)
      if (channelId) {
        return `${CONFIG_DIR}/${channelId}.json`
      }
    }
    return undefined
  })()
  const configExist = fs.existsSync(configPath)
  const configV1Exist = !!configPathV1 && fs.existsSync(configPathV1)
  const realConfigPath = configExist ? configPath : configV1Exist ? configPathV1 : undefined
  if (!realConfigPath) return

  console.log('[Config] 迁移旧版配置数据')
  try {
    const str = fs.readFileSync(realConfigPath, 'utf8')
    // LevelDB 异步写入。保留源文件，写入中断后重启仍可迁移。
    configRef.current = JSON.parse(str) as IChannelConfig
  } catch (e) {
    console.error(`[Config] ${realConfigPath} 解析失败`, e)
  }
}

// config 每次 load 出来的时候就去进行注册。注册时内部会处理升级逻辑
export function registerAndUpgradeConfig(configRef: IChannelConfigWrapper, channelUnionId: ChannelUnionId | 'default') {
  // 如果没有 default config，无需处理，使用 dicecore 内部的 default config
  if (channelUnionId === 'default' && isEmpty(configRef.current)) {
    return
  }
  // 我们确保每个 channel 都生成一份配置，以便同步
  if (isEmpty(configRef.current)) {
    configRef.current = cloneDeep(ConfigProvider.defaultConfig.config)
  }
  ConfigProvider.register(channelUnionId, configRef.current)
}
