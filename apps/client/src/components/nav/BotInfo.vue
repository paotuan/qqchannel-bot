<template>
  <div v-if="bot.info" class="flex items-center gap-2 mr-2">
    <div class="max-w-60 line-clamp-2 break-all">{{ bot.info.username }}
      <template v-if="channel.selectedChannel">@{{ guildOrChannelName }}</template>
    </div>
    <div class="tooltip tooltip-left" :class="status.tooltip" :data-tip="status.text">
      <div class="avatar indicator">
        <div class="w-10 rounded-full">
          <img :src="bot.info.avatar" alt="avatar" />
        </div>
        <span class="indicator-item indicator-bottom indicator-end badge" :class="status.badge" :style="styleAdjust" />
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useBotStore } from '../../store/bot'
import { useChannelStore } from '../../store/channel'
import { useUIStore } from '../../store/ui'
import { computed } from 'vue'

const bot = useBotStore()
const channel = useChannelStore()
const ui = useUIStore()

const guildOrChannelName = computed(() => {
  const guildName = channel.selectedChannel?.guildName
  const channelName = channel.selectedChannel?.name
  if (guildName === channelName) {
    return guildName
  } else {
    return `${guildName}-${channelName}`
  }
})

const status = computed(() => {
  if (!ui.connectionStatus) {
    return { badge: 'badge-error', tooltip: 'tooltip-error', text: '与服务端的连接已断开！' }
  }
  if (channel.selectedChannel || bot.listenAllEnabled) {
    const text = bot.listenAllEnabled ? '正在自动监听新子频道' : '机器人努力工作中！'
    return { badge: 'badge-success', tooltip: 'tooltip-success', text }
  }
  return { badge: 'badge-warning', tooltip: 'tooltip-warning', text: '当前网页尚未进入子频道' }
})

const styleAdjust = {
  '--tw-scale-x': 0.75,
  '--tw-scale-y': 0.75,
  '--tw-translate-x': '25%',
  '--tw-translate-y': '25%'
}
</script>
