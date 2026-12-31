import type { FastifyInstance } from 'fastify';
import { formatMoney, parseSettings } from '@laundry/shared';
import { isGoneToken, type PushMessage } from '../lib/push';
import type { Ctx } from '../lib/service-context';

/**
 * Push notifications to the customer app when staff move an order on. Services record a notice on
 * the request's context (`notifyOrder`); they are sent once the request has succeeded (app.ts), so
 * a rolled-back change never reaches a phone. Jobs and the customer's own actions carry no notices.
 */
export type OrderNoticeKind =
  | 'received' | 'pickup_en_route' | 'picked_up' | 'ready' | 'out_for_delivery' | 'cancelled'
  | 'missed_pickup' | 'missed_delivery' | 'late_credit' | 'referral' | 'issue_reply' | 'repeat_placed' | 'repeat_failed';

export interface OrderNotice {
  tenantId: string;
  orderId: string;
  kind: OrderNoticeKind;
  /** Money or a day, for the texts that mention one. */
  amount?: number;
  extra?: string;
  /** Someone other than the order's customer (the friend who referred them). */
  customerId?: string;
}

export function notifyOrder(ctx: Ctx, orderId: string, kind: OrderNoticeKind, more: Pick<OrderNotice, 'amount' | 'extra' | 'customerId'> = {}) {
  ctx.notices?.push({ tenantId: ctx.tenantId, orderId, kind, ...more });
}

type Lang = 'en' | 'ar';
interface Vars {
  no: string;
  shop: string;
  curbside: boolean;
  extra: string;
}

const TEXT: Record<OrderNoticeKind, Record<Lang, (v: Vars) => { title: string; body: string }>> = {
  received: {
    en: (v) => ({ title: 'We have your order', body: `${v.shop} has order ${v.no}. We’ll tell you when it’s ready.` }),
    ar: (v) => ({ title: 'استلمنا طلبك', body: `الطلب ${v.no} لدى ${v.shop}. سنخبرك عندما يكون جاهزًا.` }),
  },
  pickup_en_route: {
    en: (v) => ({ title: 'Driver on the way', body: `${v.shop}’s driver is on the way to collect order ${v.no}.` }),
    ar: (v) => ({ title: 'السائق في الطريق', body: `سائق ${v.shop} في الطريق لاستلام الطلب ${v.no}.` }),
  },
  picked_up: {
    en: (v) => ({ title: 'We have your clothes', body: `${v.shop}’s driver collected order ${v.no} and is taking it to the shop.` }),
    ar: (v) => ({ title: 'استلمنا ملابسك', body: `استلم سائق ${v.shop} الطلب ${v.no} وهو في طريقه إلى المغسلة.` }),
  },
  missed_pickup: {
    en: (v) => ({ title: 'We missed you', body: `${v.shop}’s driver came to collect order ${v.no} but nobody was there. Contact them to agree a new time.` }),
    ar: (v) => ({ title: 'لم نجدك', body: `جاء سائق ${v.shop} لاستلام الطلب ${v.no} ولم يجد أحدًا. تواصل معهم للاتفاق على وقت جديد.` }),
  },
  missed_delivery: {
    en: (v) => ({ title: 'We missed you', body: `${v.shop}’s driver came with order ${v.no} but nobody was there. Contact them to agree a new time.` }),
    ar: (v) => ({ title: 'لم نجدك', body: `جاء سائق ${v.shop} بالطلب ${v.no} ولم يجد أحدًا. تواصل معهم للاتفاق على وقت جديد.` }),
  },
  late_credit: {
    en: (v) => ({ title: 'Sorry we were late', body: `${v.shop} added ${v.extra} to your wallet because order ${v.no} was late.` }),
    ar: (v) => ({ title: 'نعتذر عن التأخير', body: `أضافت ${v.shop} ${v.extra} إلى محفظتك لأن الطلب ${v.no} تأخر.` }),
  },
  referral: {
    en: (v) => ({ title: 'Your friend ordered', body: `${v.shop} added ${v.extra} to your wallet for bringing a friend.` }),
    ar: (v) => ({ title: 'صديقك طلب', body: `أضافت ${v.shop} ${v.extra} إلى محفظتك لأنك دعوت صديقًا.` }),
  },
  issue_reply: {
    en: (v) => ({ title: 'Reply to your problem', body: `${v.shop} answered about order ${v.no}.` }),
    ar: (v) => ({ title: 'رد على مشكلتك', body: `ردّت ${v.shop} بخصوص الطلب ${v.no}.` }),
  },
  repeat_placed: {
    en: (v) => ({ title: 'Your repeat order is booked', body: `${v.shop} will collect on ${v.extra}. Don’t need it this time? Cancel it in the app.` }),
    ar: (v) => ({ title: 'تم حجز طلبك المتكرر', body: `ستستلم ${v.shop} ملابسك في ${v.extra}. لا تحتاجه هذه المرة؟ ألغه من التطبيق.` }),
  },
  repeat_failed: {
    en: (v) => ({ title: 'We couldn’t book your repeat order', body: `Your repeat order at ${v.shop} for ${v.extra} was not placed. Open the app to order.` }),
    ar: (v) => ({ title: 'تعذر حجز طلبك المتكرر', body: `لم يتم حجز طلبك المتكرر لدى ${v.shop} ليوم ${v.extra}. افتح التطبيق للطلب.` }),
  },
  ready: {
    en: (v) => ({ title: 'Ready to collect', body: `Order ${v.no} is ready at ${v.shop}.${v.curbside ? ' Coming by car? Tap I’m outside when you arrive.' : ''}` }),
    ar: (v) => ({ title: 'جاهز للاستلام', body: `الطلب ${v.no} جاهز لدى ${v.shop}.${v.curbside ? ' قادم بالسيارة؟ اضغط «أنا بالخارج» عند وصولك.' : ''}` }),
  },
  out_for_delivery: {
    en: (v) => ({ title: 'On its way', body: `Order ${v.no} from ${v.shop} is out for delivery.` }),
    ar: (v) => ({ title: 'في الطريق إليك', body: `الطلب ${v.no} من ${v.shop} في طريقه إليك.` }),
  },
  cancelled: {
    en: (v) => ({ title: 'Order cancelled', body: `${v.shop} cancelled order ${v.no}. Contact them if you didn’t expect this.` }),
    ar: (v) => ({ title: 'تم إلغاء الطلب', body: `ألغت ${v.shop} الطلب ${v.no}. تواصل معهم إن لم يكن هذا متوقعًا.` }),
  },
};

/** The notification's title and body in the device's language. */
export function noticeText(kind: OrderNoticeKind, lang: string, v: Vars) {
  return TEXT[kind][lang === 'ar' ? 'ar' : 'en'](v);
}

/** Send the request's notices. Never throws: a notification is a courtesy, the staff action already happened. */
export async function sendOrderNotices(app: FastifyInstance, notices: OrderNotice[]) {
  const send = app.config.pushSend;
  if (!send || !notices.length) return;
  try {
    const seen = new Set<string>();
    const messages: PushMessage[] = [];
    for (const n of notices) {
      const key = `${n.orderId}:${n.kind}:${n.customerId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const order = await app.prisma.order.findFirst({
        where: { id: n.orderId, tenantId: n.tenantId },
        select: {
          orderNo: true,
          appRef: true,
          outbound: true,
          customer: { select: { appUserId: true } },
          tenant: { select: { name: true, nameAr: true, settings: true } },
        },
      });
      const other = n.customerId ? await app.prisma.customer.findFirst({ where: { id: n.customerId, tenantId: n.tenantId }, select: { appUserId: true } }) : null;
      const appUserId = n.customerId ? other?.appUserId : order?.customer?.appUserId;
      if (!order || !appUserId) continue;
      // A delivery order is announced when it leaves the shop, not when it's ready.
      if (n.kind === 'ready' && order.outbound === 'DELIVERY') continue;
      const { customerApp: a, currency } = parseSettings(order.tenant.settings);
      if (!a.enabled) continue;
      const tokens = await app.prisma.appPushToken.findMany({ where: { appUserId } });
      for (const t of tokens) {
        const shop = t.lang === 'ar' && order.tenant.nameAr ? order.tenant.nameAr : order.tenant.name;
        const no = order.orderNo !== null ? String(order.orderNo) : (order.appRef ?? '');
        const text = noticeText(n.kind, t.lang, { no, shop, curbside: a.counter && a.curbside && order.outbound === 'COLLECT', extra: n.amount !== undefined ? formatMoney(n.amount, currency, { lang: t.lang === 'ar' ? 'ar' : 'en' }) : (n.extra ?? '') });
        // A friend's order is theirs to see, so that notice opens the laundry only.
        messages.push({ to: t.token, ...text, data: { ...(n.customerId ? {} : { orderId: n.orderId }), laundryId: n.tenantId }, sound: 'default', channelId: 'orders' });
      }
    }
    if (!messages.length) return;
    const tickets = await send(messages);
    const gone = messages.filter((_, i) => tickets[i] && isGoneToken(tickets[i])).map((m) => m.to);
    if (gone.length) await app.prisma.appPushToken.deleteMany({ where: { token: { in: gone } } });
    const failed = tickets.filter((t) => t.status === 'error' && !isGoneToken(t)).length;
    if (failed) app.log.warn({ failed, sent: messages.length }, 'some order notifications were not sent');
  } catch (err) {
    app.log.error({ err }, 'order notifications failed');
  }
}
