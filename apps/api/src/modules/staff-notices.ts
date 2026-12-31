import type { FastifyInstance } from 'fastify';
import { can, effectivePermissions, type Action, type Module } from '@laundry/shared';
import { isGoneToken, type PushMessage } from '../lib/push';

/** Alerts on the phones of a laundry's own staff (the laundry side of the app). */
export type StaffNoticeKind = 'new_order' | 'outside' | 'issue' | 'assigned' | 'morning';

interface Vars {
  no?: string;
  name?: string;
  due?: number;
  late?: number;
}

const TEXT: Record<StaffNoticeKind, Record<'en' | 'ar', (v: Vars) => { title: string; body: string }>> = {
  new_order: {
    en: (v) => ({ title: 'New app order', body: `${v.name}, order ${v.no}.` }),
    ar: (v) => ({ title: 'طلب جديد من التطبيق', body: `${v.name}، الطلب ${v.no}.` }),
  },
  outside: {
    en: (v) => ({ title: 'Customer outside', body: `${v.name} is waiting in the car for order ${v.no}.` }),
    ar: (v) => ({ title: 'عميل في الخارج', body: `${v.name} ينتظر في السيارة لاستلام الطلب ${v.no}.` }),
  },
  issue: {
    en: (v) => ({ title: 'A customer reported a problem', body: `${v.name}, order ${v.no}. Answer within a day.` }),
    ar: (v) => ({ title: 'أبلغ عميل عن مشكلة', body: `${v.name}، الطلب ${v.no}. يرجى الرد خلال يوم.` }),
  },
  assigned: {
    en: (v) => ({ title: 'New stop for you', body: `${v.name}, order ${v.no}.` }),
    ar: (v) => ({ title: 'محطة جديدة لك', body: `${v.name}، الطلب ${v.no}.` }),
  },
  morning: {
    en: (v) => ({ title: v.late ? `${v.late} late` : 'Today', body: `Orders to finish today: ${v.due}. Already late: ${v.late}.` }),
    ar: (v) => ({ title: v.late ? `متأخر: ${v.late}` : 'اليوم', body: `طلبات يجب إنجازها اليوم: ${v.due}. متأخرة: ${v.late}.` }),
  },
};

/** Who hears about it: one person, or everyone whose role covers one of these. */
type Audience = { userId: string } | { any: [Module, Action][] };

/** Never throws: an alert is a courtesy, what it is about already happened. */
export async function notifyStaff(app: FastifyInstance, tenantId: string, kind: StaffNoticeKind, vars: Vars, to: Audience, data: Record<string, string> = {}) {
  const send = app.config.pushSend;
  if (!send) return;
  try {
    const tokens = await app.prisma.staffPushToken.findMany({
      where: { tenantId, user: { isActive: true, tenantId }, ...('userId' in to ? { userId: to.userId } : {}) },
      include: { user: { select: { role: { select: { key: true, permissions: true } } } } },
    });
    const messages: PushMessage[] = tokens
      .filter((t) => {
        if ('userId' in to) return true;
        const perms = t.user.role && effectivePermissions(t.user.role.key, t.user.role.permissions);
        return to.any.some(([m, a]) => can(perms, m, a));
      })
      .map((t) => ({ to: t.token, ...TEXT[kind][t.lang === 'ar' ? 'ar' : 'en'](vars), data: { business: '1', ...data }, sound: 'default', channelId: 'orders' }));
    if (!messages.length) return;
    const tickets = await send(messages);
    const gone = messages.filter((_, i) => tickets[i] && isGoneToken(tickets[i])).map((m) => m.to);
    if (gone.length) await app.prisma.staffPushToken.deleteMany({ where: { token: { in: gone } } });
  } catch (err) {
    app.log.error({ err }, 'staff alert failed');
  }
}
