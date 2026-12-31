import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { addMonths, bhMonth, formatMobile, formatMoney, type CurrencyCode } from '@laundry/shared';
import { api } from '../../lib/api';
import { currentLang } from '../../i18n';
import { date } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Field, Loading, Modal, Select, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast';
import { monthName } from '../settings/FeesSettings';

interface Escalated {
  id: string;
  shop: string;
  shopPhone: string | null;
  customer: string;
  customerPhone: string;
  no: string;
  kind: string;
  text: string;
  reply: string | null;
  escalatedAt: string;
}
interface Service {
  laundries: { tenantId: string; name: string; orders: number; late: number; lateNow: number; openIssues: number }[];
  escalated: Escalated[];
}
export const useServiceAdmin = () => useQuery({ queryKey: ['platform-service'], queryFn: () => api.get<Service>('/api/platform/service') });

/** Which laundries keep their promises, and the problems customers brought to Ghassla. */
export function ServiceAdmin() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useServiceAdmin();
  const [closing, setClosing] = useState<Escalated | null>(null);
  const [note, setNote] = useState('');
  const close = useMutation({
    mutationFn: () => api.post(`/api/platform/issues/${closing!.id}/close`, { note }),
    onSuccess: () => {
      toast.success(t('common.saved'));
      setClosing(null);
      setNote('');
    },
    onError: (e) => toast.error(e),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['platform-service'] }),
  });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  return (
    <div className="space-y-4">
      <Card title={t('service.escalated')}>
        {q.data.escalated.length === 0 && <p className="text-sm text-slate-500">{t('service.noEscalated')}</p>}
        <ul className="divide-y divide-slate-100">
          {q.data.escalated.map((i) => (
            <li key={i.id} className="space-y-1 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold bidi">{i.shop}</span>
                <Badge color="amber">{t(`problems.kind.${i.kind}`)}</Badge>
                <span className="text-slate-500">
                  {i.no} · {date(i.escalatedAt)}
                </span>
              </div>
              {i.text && <p dir="auto" className="whitespace-pre-line">{i.text}</p>}
              {i.reply && <p dir="auto" className="border-s-2 border-slate-200 ps-3 text-slate-600">{i.reply}</p>}
              <p className="text-slate-600">
                {t('service.customer')}: <bdi>{i.customer}</bdi> <bdi dir="ltr">{formatMobile(i.customerPhone)}</bdi>
                {i.shopPhone && (
                  <>
                    {' '}
                    · {t('service.laundry')}: <bdi dir="ltr">{i.shopPhone}</bdi>
                  </>
                )}
              </p>
              <Button size="sm" onClick={() => setClosing(i)}>
                {t('service.close')}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t('service.onTime')} bodyClassName="p-0 overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{t('service.laundry')}</th>
              <th className="num">{t('service.lateNow')}</th>
              <th className="num">{t('service.openIssues')}</th>
              <th className="num">{t('service.onTimePercent')}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.laundries.map((l) => (
              <tr key={l.tenantId}>
                <td className="font-medium bidi">{l.name}</td>
                <td className="num">{l.lateNow > 0 ? <Badge color="red">{l.lateNow}</Badge> : 0}</td>
                <td className="num">{l.openIssues}</td>
                <td className="num">{l.orders > 0 ? t('service.ratio', { percent: Math.round(((l.orders - l.late) / l.orders) * 100), n: l.orders }) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Modal
        open={!!closing}
        onClose={() => setClosing(null)}
        title={t('service.close')}
        footer={
          <Button disabled={note.trim().length < 2} loading={close.isPending} onClick={() => close.mutate()}>
            {t('service.close')}
          </Button>
        }
      >
        <Field label={t('service.note')}>
          <Textarea dir="auto" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}

interface Fees {
  ended: boolean;
  totals: { currency: CurrencyCode; total: number; paid: number }[];
  laundries: { tenantId: string; name: string; currency: CurrencyCode; terms: { percent: number; on: 'MARKET' | 'APP' }; orders: number; fee: number; paidAt: string | null; paidAmount: number | null }[];
}

const inCurrency = (v: number, c: CurrencyCode) => formatMoney(v, c, { lang: currentLang() });

/** Ghassla's income from fees, month by month. */
export function FeesAdmin() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [month, setMonth] = useState(bhMonth());
  const q = useQuery({ queryKey: ['platform-fees', month], queryFn: () => api.get<Fees>(`/api/platform/fees?month=${month}`) });
  const mark = useMutation({
    mutationFn: ({ id, paid }: { id: string; paid: boolean }) => api.put(`/api/platform/fees/${id}/${month}`, { paid }),
    onSuccess: () => {
      toast.success(t('common.saved'));
      void qc.invalidateQueries({ queryKey: ['platform-fees'] });
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Card
      title={t('fees.income')}
      actions={
        <Select aria-label={t('fees.month')} className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
          {Array.from({ length: 13 }, (_, i) => addMonths(bhMonth(), -i)).map((m) => (
            <option key={m} value={m}>
              {monthName(m)}
            </option>
          ))}
        </Select>
      }
    >
      <p className="mb-3 text-sm text-slate-600">{t('fees.adminHint')}</p>
      {q.error ? (
        <ErrorBox error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : q.data.laundries.length === 0 ? (
        <p className="text-sm text-slate-500">{t('fees.nobody')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t('service.laundry')}</th>
                <th>{t('fees.rate')}</th>
                <th className="num">{t('fees.orders')}</th>
                <th className="num">{t('fees.fee')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {q.data.laundries.map((l) => (
                <tr key={l.tenantId}>
                  <td className="font-medium bidi">{l.name}</td>
                  <td>
                    {l.terms.percent}% · {t(`fees.on.${l.terms.on}`)}
                  </td>
                  <td className="num">{l.orders}</td>
                  <td className="num font-semibold">{inCurrency(l.fee, l.currency)}</td>
                  <td>
                    {l.paidAt ? (
                      <span className="flex items-center gap-2">
                        <Badge color="green">{t('fees.paidOn', { date: date(l.paidAt) })}</Badge>
                        <Button size="sm" variant="ghost" onClick={() => mark.mutate({ id: l.tenantId, paid: false })}>
                          {t('fees.undo')}
                        </Button>
                      </span>
                    ) : q.data.ended && l.fee > 0 ? (
                      <Button size="sm" variant="secondary" loading={mark.isPending && mark.variables?.id === l.tenantId} onClick={() => mark.mutate({ id: l.tenantId, paid: true })}>
                        {t('fees.markPaid')}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {q.data.totals.map((x) => (
                <tr key={x.currency} className="font-semibold">
                  <td colSpan={3}>{t('fees.total', { paid: inCurrency(x.paid, x.currency) })}</td>
                  <td className="num">{inCurrency(x.total, x.currency)}</td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
