import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { bhMonth } from '@laundry/shared';
import { api } from '../../lib/api';
import { withCurrency, date } from '../../lib/format';
import { Badge, Card, ErrorBox, Loading } from '../../components/ui';

interface Data {
  terms: { percent: number; on: 'MARKET' | 'APP' };
  months: { month: string; orders: number; sales: number; fee: number; paidAt: string | null }[];
}
export const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** The laundry's monthly statement of what it owes Ghassla. */
export default function FeesSettings() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['fees'], queryFn: () => api.get<Data>('/api/growth/fees') });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  const { terms, months } = q.data;
  return (
    <Card title={t('fees.title')}>
      <p className="mb-3 text-sm text-slate-600">{terms.percent > 0 ? t(`fees.terms.${terms.on}`, { percent: terms.percent }) : t('fees.none')}</p>
      {months.length > 0 && (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{t('fees.month')}</th>
                <th className="num">{t('fees.orders')}</th>
                <th className="num">{t('fees.sales')}</th>
                <th className="num">{t('fees.fee')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <td className="font-medium">{monthName(m.month)}</td>
                  <td className="num">{m.orders}</td>
                  <td className="num">{withCurrency(m.sales)}</td>
                  <td className="num font-semibold">{withCurrency(m.fee)}</td>
                  <td>{m.paidAt ? <Badge color="green">{t('fees.paidOn', { date: date(m.paidAt) })}</Badge> : <Badge color={m.month === bhMonth() ? 'gray' : 'amber'}>{t(m.month === bhMonth() ? 'fees.running' : 'fees.due')}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
