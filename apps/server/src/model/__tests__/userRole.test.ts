import { describe, expect, it } from 'vitest'
import { convertRoleIds, isKookAdminPermission } from '../userRole'

describe('KOOK admin & role recognition', () => {
  it('detects KOOK GUILD_ADMIN and GUILD_MANAGE permission bits', () => {
    expect(isKookAdminPermission(1 << 0)).toBe(true) // GUILD_ADMIN
    expect(isKookAdminPermission(1 << 1)).toBe(true) // GUILD_MANAGE
    expect(isKookAdminPermission((1 << 11) | (1 << 12))).toBe(false) // CHANNEL_VIEW | CHANNEL_MESSAGE
    expect(isKookAdminPermission(0)).toBe(false)
  })

  it('recognizes KOOK guild owner as admin even without admin role ids', () => {
    expect(
      convertRoleIds([], {
        platform: 'kook',
        userId: '10001',
        masterId: '10001',
        adminRoleIds: new Set(['9001']),
      }),
    ).toBe('admin')
  })

  it('recognizes KOOK member with admin/manage role as manager', () => {
    expect(
      convertRoleIds([{ id: '8888' }, { id: '9001' }], {
        platform: 'kook',
        userId: '20002',
        masterId: '10001',
        adminRoleIds: new Set(['9001']),
      }),
    ).toBe('manager')
  })

  it('treats KOOK member without owner or admin roles as regular user', () => {
    expect(
      convertRoleIds([{ id: '8888' }], {
        platform: 'kook',
        userId: '30003',
        masterId: '10001',
        adminRoleIds: new Set(['9001']),
      }),
    ).toBe('user')
  })

  it('preserves existing QQ guild and QQ group role mapping', () => {
    expect(convertRoleIds([{ id: '4' }], { platform: 'qqguild' })).toBe('admin')
    expect(convertRoleIds([{ id: '2' }], { platform: 'qqguild' })).toBe('manager')
    expect(convertRoleIds([{ id: '5' }], { platform: 'qqguild' })).toBe('manager')
    expect(convertRoleIds([{ id: 'owner' }], { platform: 'qq' })).toBe('admin')
    expect(convertRoleIds([{ id: 'admin' }], { platform: 'qq' })).toBe('manager')
    expect(convertRoleIds([{ id: 'member' }], { platform: 'qq' })).toBe('user')
  })
})
