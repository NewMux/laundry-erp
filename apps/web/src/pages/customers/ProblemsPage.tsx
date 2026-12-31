import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MessageSquareWarning } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { currencySymbol, dateTime, withCurrency } from '../../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Switch, Tabs, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast';

interface Issue {
  id: string;
  orderId: string;
  no: string;
  customer: string;
  kind: string;
  text: string;
  reply: string | null;
  repliedBy: string | null;
  credit: number;
  escalated: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

/** Problems customers reported from the app. After a day without a solution they can bring Ghassla in. */
export default function ProblemsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const { can, readOnly } = useAuth();
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [answering, setAnswering] = useState<Issue | null>(null);
  const [v, setV] = useState({ reply: '', credit: '', resolve: true });
  const q = useQuery({ queryKey: ['issues'], queryFn: () => api.get<{ open: Issue[]; done: Issue[] }>('/api/growth/issues') });
  const save = useMutation({
    mutationFn: () => api.post(`/api/growth/issues/${answering!.id}/answer`, { reply: v.reply, credit: Number(v.credit) || 0, resolve: v.resolve }),
    onSuccess: () => {
      toast.success(t('common.saved'));
      setAnswering(null);
      void qc.invalidateQueries({ queryKey: ['issues'] });
    },
  });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  const list = q.data[tab];
  return (
    <div className="mx-auto max-w-4xl p-3 md:p-6">
      <PageHeader title={t('problems.title')} subtitle={t('problems.hint')} />
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ value: 'open', label: t('problems.open'), count: q.data.open.length || undefined }, { value: 'done', label: t('problems.done') }]} />
      {!list.length ? (
        <Empty icon={<MessageSquareWarning className="size-8" />} title={t(`problems.empty.${tab}`)} />
      ) : (
        <div className="space-y-3">
          {list.map((i) => (
            <Card key={i.id} bodyClassName="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color="amber">{t(`problems.kind.${i.kind}`)}</Badge>
                {i.escalated && <Badge color="red">{t('problems.escalated')}</Badge>}
                <Link to={`/orders/${i.orderId}`} className="font-semibold hover:underline">
                  {i.no}
                </Link>
                <span className="text-sm text-slate-600">
                  <bdi>{i.customer}</bdi> · {dateTime(i.createdAt)}
                </span>
              </div>
              {i.text && <p dir="auto" className="whitespace-pre-line text-sm">{i.text}</p>}
              {i.reply && (
                <p dir="auto" className="border-s-2 border-slate-200 ps-3 text-sm text-slate-600">
                  {i.repliedBy && <span className="font-medium">{i.repliedBy}: </span>}
                  {i.reply}
                  {i.credit > 0 && ` (${t('problems.credited', { amount: withCurrency(i.credit) })})`}
                </p>
              )}
              {!i.resolvedAt && !readOnly && can('customers', 'edit') && (
                <Button
                  size="sm"
                  onClick={() => {
                    setV({ reply: '', credit: '', resolve: true });
                    save.reset();
                    setAnswering(i);
                  }}
                >
                  {t('problems.answer')}
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={!!answering}
        onClose={() => setAnswering(null)}
        title={t('problems.answer')}
        footer={
          <Button loading={save.isPending} disabled={v.reply.trim().length < 2} onClick={() => save.mutate()}>
            {t('problems.send')}
          </Button>
        }
      >
        <div className="space-y-3">
          <Field label={t('problems.reply')}>
            <Textarea dir="auto" rows={3} maxLength={500} value={v.reply} onChange={(e) => setV({ ...v, reply: e.target.value })} />
          </Field>
          {can('wallet', 'edit') && (
            <Field label={t('problems.credit', { currency: currencySymbol() })} hint={t('problems.creditHint')}>
              <Input inputMode="decimal" className="w-32" placeholder="0.000" value={v.credit} onChange={(e) => setV({ ...v, credit: e.target.value.replace(/[^\d.]/g, '') })} />
            </Field>
          )}
          {answering?.escalated ? <p className="text-sm text-slate-600">{t('problems.ghasslaCloses')}</p> : <Switch checked={v.resolve} onChange={(resolve) => setV({ ...v, resolve })} label={t('problems.resolve')} />}
          {save.error && <ErrorBox error={save.error} />}
        </div>
      </Modal>
    </div>
  );
}
