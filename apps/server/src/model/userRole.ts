import type { UserRole } from '@paotuan/config'

// KOOK 权限位：https://developer.kookapp.cn/doc/http/guild-role
const KOOK_PERMISSION_GUILD_ADMIN = 1 << 0
const KOOK_PERMISSION_GUILD_MANAGE = 1 << 1

export interface RoleResolveContext {
  platform?: string
  userId?: string
  masterId?: string
  adminRoleIds?: ReadonlySet<string>
}

export function isKookAdminPermission(permissions: number): boolean {
  return (permissions & (KOOK_PERMISSION_GUILD_ADMIN | KOOK_PERMISSION_GUILD_MANAGE)) !== 0
}

// 用户权限 id 适配
// qq 频道使用数字：https://bot.q.qq.com/wiki/develop/nodesdk/model/role.html#DefaultRoleIDs
// qq 群使用字符串：https://bot.q.qq.com/wiki/develop/api-v2/autogen/event/group_message_create.html#schema-user
// kook 使用服务器 master_id（群主）及角色权限位（GUILD_ADMIN / GUILD_MANAGE）
export function convertRoleIds(
  roles: { id: string }[] = [],
  context: RoleResolveContext = {},
): UserRole {
  const ids = roles.map(role => role.id)
  if (context.platform === 'kook') {
    if (context.masterId && context.userId === context.masterId) {
      return 'admin'
    }
    if (context.adminRoleIds && ids.some(id => context.adminRoleIds!.has(id))) {
      return 'manager'
    }
    return 'user'
  }
  if (ids.includes('4') || ids.includes('owner')) {
    return 'admin'
  } else if (ids.includes('2') || ids.includes('5') || ids.includes('admin')) {
    return 'manager'
  } else {
    return 'user'
  }
}
