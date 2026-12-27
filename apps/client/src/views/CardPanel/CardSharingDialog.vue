<template>
  <button v-if="bot.platform !== 'offline'" class="btn btn-outline" :class="{ 'btn-primary': groupId }" @click="open">
    <LinkIcon class="size-5" />
    {{ groupId ? '共享中 · ' + members.length : '关联共享' }}
  </button>
  <d-modal v-model:visible="visible" title="人物卡关联共享" :lock="saving">
    <div class="text-sm space-y-3">
      <p v-if="!initialGroup">以当前频道的关联为起点，勾选一起跑团的群或子频道。其他频道的原有关联会保留，退出共享后恢复。</p>
      <p v-else>取消勾选的频道将恢复各自原来的关联。其他频道继续共享。</p>
<!--      <p class="text-warning-content bg-warning/70 rounded-lg p-3">任一频道换卡或解绑都会影响所有共享频道。请检查各频道的指令权限。</p>-->
      <input v-model.trim="keyword" class="input input-sm input-bordered w-full" placeholder="搜索群名或频道名" />
      <label class="flex items-center gap-3 cursor-pointer">
        <input type="checkbox" class="checkbox checkbox-sm checkbox-primary"
               :checked="allSelected" :indeterminate="selectedCount > 0 && !allSelected"
               :disabled="saving || !selectableIds.size" @change="toggleAll" />
        {{ keyword ? '全选搜索结果' : '全选' }}
      </label>
      <div class="max-h-64 overflow-y-auto divide-y divide-base-200">
        <label v-for="item in filtered" :key="item.id" class="flex items-center gap-3 py-2 cursor-pointer">
          <input v-model="selected" type="checkbox" class="checkbox checkbox-sm checkbox-primary"
                 :value="item.id" :disabled="saving || !selectableIds.has(item.id)" />
          <span class="min-w-0 flex-1 break-all">{{ item.name || item.channelId || item.id }}</span>
          <span v-if="item.id === activeChannelId" class="badge badge-sm badge-primary">当前</span>
          <span v-else-if="item.busy" class="text-xs opacity-60">已在其他组</span>
        </label>
        <p v-if="!filtered.length" class="py-4 text-center">没有匹配的频道</p>
      </div>
      <p class="opacity-70">已选 {{ selected.length }} 个频道。找不到群？请在群内发一条机器人能收到的消息。</p>
      <p v-if="initialGroup && initialMembers.length === 1" class="text-error">你是最后一个频道，退出将删除共享关联并恢复原有关联。</p>
    </div>
    <template #action>
      <button v-if="initialGroup" class="btn btn-ghost text-error mr-auto" :disabled="saving" @click="save(true)">退出共享</button>
      <button class="btn" :disabled="saving" @click="visible = false">取消</button>
      <button class="btn btn-primary" :disabled="saving || !changed" @click="save(false)">
        {{ initialGroup ? '保存范围' : '创建共享' }}
      </button>
    </template>
  </d-modal>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { LinkIcon } from '@heroicons/vue/24/outline'
import type { ICardSharingReq } from '@paotuan/types'
import DModal from '../../dui/modal/DModal.vue'
import { useBotStore } from '../../store/bot'
import { useChannelStore } from '../../store/channel'
import { activeChannelId, yGlobalStoreRef } from '../../store/ystore'
import ws from '../../api/ws'
import { Toast } from '../../utils'

const bot = useBotStore()
const channels = useChannelStore()
const groups = computed<Record<string, string>>(() => yGlobalStoreRef.value?.cardLinkGroups ?? {})
const groupId = computed(() => groups.value[activeChannelId.value] ?? null)
const members = computed(() => groupId.value
  ? Object.keys(groups.value).filter(id => groups.value[id] === groupId.value)
  : [activeChannelId.value])
const visible = ref(false)
const saving = ref(false)
const keyword = ref('')
const initialGroup = ref<string | null>(null)
const initialMembers = ref<string[]>([])
const selected = ref<string[]>([])

const options = computed(() => {
  const list = (channels.guildList ?? []).flatMap(guild => guild.channels.map(channel => {
    const id = `${bot.platform}_${guild.id}_${channel.id}`
    // 服务端在名称缺失时会用 ID 占位。
    const names = [guild.name, channel.name].filter(name => name && name !== guild.id && name !== channel.id)
    const name = [...new Set(names)].join(' / ')
    const busy = !!groups.value[id] && groups.value[id] !== initialGroup.value
    return { id, name, busy, guildId: guild.id, channelId: channel.id }
  }))
  // 机器人重启后，部分群尚未发言，仍要允许移出共享。
  for (const id of initialMembers.value) {
    if (!list.some(item => item.id === id)) {
      list.push({ id, name: '', busy: false, guildId: '', channelId: '' })
    }
  }
  return list
})
const filtered = computed(() => options.value.filter(item =>
  item.name.toLowerCase().includes(keyword.value.toLowerCase())))
const selectableIds = computed(() => new Set(filtered.value
  .filter(item => item.id !== activeChannelId.value && !item.busy)
  .map(item => item.id)))
const selectedCount = computed(() => selected.value.filter(id => selectableIds.value.has(id)).length)
const allSelected = computed(() => selectableIds.value.size > 0 && selectedCount.value === selectableIds.value.size)
const added = computed(() => selected.value.filter(id => !initialMembers.value.includes(id)))
const removed = computed(() => initialMembers.value.filter(id => !selected.value.includes(id)))
const changed = computed(() => added.value.length || removed.value.length)

function toggleAll() {
  selected.value = allSelected.value
    ? selected.value.filter(id => !selectableIds.value.has(id))
    : [...new Set([...selected.value, ...selectableIds.value])]
}

function open() {
  initialGroup.value = groupId.value
  initialMembers.value = [...members.value]
  selected.value = [...members.value]
  keyword.value = ''
  visible.value = true
}

async function save(exit: boolean) {
  if (saving.value) return
  if (exit && !window.confirm(members.value.length === 1
    ? '退出将删除最后一份共享关联，恢复本频道原有关联。确定退出吗？'
    : '本频道将恢复原有关联，其他频道继续共享。确定退出吗？')) return
  saving.value = true
  try {
    const add = options.value.filter(item => added.value.includes(item.id))
      .map(({ guildId, channelId }) => ({ guildId, channelId }))
    if (!exit && add.length !== added.value.length) return Toast.error('频道列表已变化，请重新打开设置')
    const data = { groupId: initialGroup.value, add: exit ? [] : add, remove: exit ? [activeChannelId.value] : removed.value }
    const resp = await ws.request<ICardSharingReq, string>({ cmd: 'card/sharing', data })
    if (!resp.success) return Toast.error(resp.data)
    visible.value = false
    Toast.success(exit ? '已退出共享，恢复本频道原有关联' : '已更新共享范围')
  } catch {
    Toast.error('连接已断开，请刷新页面后重试')
  } finally {
    saving.value = false
  }
}
</script>
