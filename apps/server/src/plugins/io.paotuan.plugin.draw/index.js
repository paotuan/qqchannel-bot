/* eslint-env node */
module.exports = (context) => {
  const { convertOtherFormatFiles } = require('./convert')
  // 内置插件升级时服务端只清除了入口模块的缓存。
  delete require.cache[require.resolve('./deck')]
  const { loadDecks, reloadAllDecks, reloadDeck, drawDeck, drawRandomDeck, getAllDeckNames } = require('./deck')
  const { roll, render, h, sendMessageToUser } = context
  // 1. 从其他格式转换
  convertOtherFormatFiles()
  // 2. 构建牌堆到内存中
  loadDecks(roll, h)
  // 抽取方法
  const deckProxy = (prop) => {
    let putBack = true // 默认抽取放回
    let name = prop.trim()
    if (name.startsWith('!') || name.startsWith('！')) {
      putBack = false
      name = name.slice(1).trim()
    }
    return drawDeck(name, putBack)
  }
  // 解析指令
  const parse = (content) => {
    let deckName = ''
    let hidden = false
    let isReset = false
    let isList = false
    const isReload = /^\s+reload\s*$/i.test(content)
    content = isReload ? '' : content.trim()
    if (content.startsWith('h')) {
      hidden = true
      content = content.slice(1).trim()
    }
    if (content.startsWith('reset')) {
      isReset = true
      content = content.slice(5).trim()
    }
    if (content.startsWith('list')) {
      isList = true
      content = content.slice(4).trim()
    }
    deckName = content
    return { deckName, hidden, isReset, isList, isReload }
  }

  return {
    id: 'io.paotuan.plugin.draw',
    name: '牌堆',
    description: '牌堆插件。使用方法详见 paotuan.io/plugin/draw.html',
    version: 5,
    preference: [
      {
        key: 'hidden',
        label: '牌堆-暗抽',
        defaultValue: '{{at用户}}偷偷抽取了牌堆！'
      },
      {
        key: 'resetSuccess',
        label: '牌堆-重置',
        defaultValue: '{{at用户}}重置牌堆{{牌堆名}}成功'
      },
      {
        key: 'reloadSuccess',
        label: '牌堆-重载成功',
        defaultValue: '牌堆重载成功，共 {{牌堆数}} 个牌堆，抽取进度已重置。'
      },
      {
        key: 'error.reloadFailed',
        label: '牌堆-重载失败',
        defaultValue: '牌堆重载失败，已保留原牌堆和抽取进度。请检查本地牌堆文件和服务端日志。'
      },
      {
        key: 'deckList',
        label: '牌堆-列出',
        defaultValue: '可用牌堆列表：'
      },
      {
        key: 'error.notFound',
        label: '牌堆-找不到牌堆',
        defaultValue: '找不到牌堆：{{牌堆名}}'
      },
      {
        key: 'error.initializeFailed',
        label: '牌堆-加载失败',
        defaultValue: '牌堆未初始化或初始化失败'
      },
      {
        key: 'error.empty',
        label: '牌堆-内容为空',
        defaultValue: '牌堆：{{牌堆名}} 为空'
      },
      {
        key: 'error.allEmpty',
        label: '牌堆-牌堆列表为空',
        defaultValue: '可用牌堆为空'
      }
    ],
    customReply: [
      {
        id: 'draw',
        name: '牌堆抽取',
        description: '/draw 牌堆名 - 抽取牌堆，省略牌堆名则进行随机选取\n/drawh - 暗抽\n/draw !牌堆名 - 不放回抽取\n/draw reset 牌堆名 - 重置牌堆，省略牌堆名则重置全部\n/draw reload - 重新读取 files 目录下的所有牌堆文件，重置所有频道的抽取进度\n/draw list - 查看所有可供抽取的牌堆名',
        command: /^\s*draw(?<content>.*)/.source, // '^\\s*draw(?<content>.*)',
        trigger: 'regex',
        handler(env, matchGroup) {
          const pref = context.getPreference(env)
          const { deckName, hidden, isReset, isList, isReload } = parse(matchGroup.content)
          // reload
          if (isReload) {
            let count
            try {
              count = loadDecks(roll, h, { strict: true })
            } catch (e) {
              console.error('[牌堆]重载失败', e)
              return render(pref['error.reloadFailed'], env)
            }
            return render(pref.reloadSuccess, { ...env, 牌堆数: count })
          }
          const formatArgs = { ...env, 牌堆名: deckName }
          // reset
          if (isReset) {
            if (deckName) {
              reloadDeck(deckName, roll, h)
            } else {
              reloadAllDecks(roll, h)
            }
            return render(pref['resetSuccess'], formatArgs)
          }
          // list
          if (isList) {
            const listNames = getAllDeckNames()
            return render(pref['deckList'], formatArgs) + '\n' + listNames.join('\n')
          }
          // draw
          try {
            let template
            if (deckName === '!' || deckName === '！') {
              template = drawRandomDeck(false)
            } else {
              template = deckName ? deckProxy(deckName) : drawRandomDeck(true)
            }
            const result = render(template, formatArgs, deckProxy)
            if (hidden) {
              sendMessageToUser(env, result)
              return render(pref['hidden'], formatArgs)
            } else {
              return result
            }
          } catch (e) {
            if (e instanceof Error) {
              return e.message
            } else {
              const message = pref[e.key]
              return render(message, { ...formatArgs, ...e.args })
            }
          }
        }
      }
    ]
  }
}
