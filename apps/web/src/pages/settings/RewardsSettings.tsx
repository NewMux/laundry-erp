import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { bhDate, type CustomerAppSettings as AppSettings, type PromoInput, type TenantSettings } from '@laundry/shared';
import { api } from '../../lib/api';
import { currencySymbol, date, shopCurrencyInfo, withCurrency } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Field, IconButton, Input, Loading, Modal, MoneyInput, Select, Switch } from '../../components/ui';
import { useToast } from '../../components/toast';
import { useSettingsForm } from './useSettings';

type Promo = PromoInput & { id: string; uses: number; given: number };
const NEW: PromoInput = { code: '', kind: 'PERCENT', value: 10, maxDiscount: null, minOrder: 0, firstOrderOnly: false, maxUses: null, endsOn: null, isActive: true };
const opt = (v: string) => (v === '' ? null : Number(v));

/** What the laundry gives customers: codes, a reward for bringing a friend, and credit when it is late. */
export default function RewardsSettings() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const { settings: s, setSettings, save, canEdit } = useSettingsForm();
  const q = useQuery({ queryKey: ['promos'], queryFn: () => api.get<{ promos: Promo[] }>('/api/growth/promos') });
  const [promo, setPromo] = useState<(PromoInput & { id?: string }) | null>(null);
  const done = () => {
    toast.success(t('common.saved'));
    setPromo(null);
    void qc.invalidateQueries({ queryKey: ['promos'] });
  };
  const savePromo = useMutation({
    mutationFn: (p: PromoInput & { id?: string }) => {
      const body = { code: p.code, kind: p.kind, value: Number(p.value), maxDiscount: p.kind === 'PERCENT' ? p.maxDiscount : null, minOrder: p.minOrder, firstOrderOnly: p.firstOrderOnly, maxUses: p.maxUses, endsOn: p.endsOn || null, isActive: p.isActive };
      return p.id ? api.put(`/api/growth/promos/${p.id}`, body) : api.post('/api/growth/promos', body);
    },
    onSuccess: done,
  });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/api/growth/promos/${id}`), onSuccess: done, onError: (e) => toast.error(e) });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!s || !q.data) return <Loading />;
  const a = s.customerApp;
  const set = (patch: Partial<AppSettings>) => setSettings({ ...s, customerApp: { ...a, ...patch } } as TenantSettings);
  const r = a.referral;
  const open = (p: PromoInput & { id?: string }) => {
    savePromo.reset();
    setPromo(p);
  };
  return (
    <div className="space-y-4">
      <Card title={t('rewards.promos')} actions={canEdit ? <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => open(NEW)}>{t('rewards.addCode')}</Button> : undefined}>
        <p className="mb-3 text-sm text-slate-600">{t('rewards.promosHint')}</p>
        {q.data.promos.length === 0 && <p className="text-sm text-slate-500">{t('rewards.noCodes')}</p>}
        <ul className="divide-y divide-slate-100">
          {q.data.promos.map((p) => {
            const on = p.isActive && !(p.endsOn && p.endsOn < bhDate()) && !(p.maxUses !== null && p.uses >= p.maxUses);
            return (
              <li key={p.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0 text-sm">
                  <span className="font-mono font-semibold">{p.code}</span> <Badge color={on ? 'green' : 'gray'}>{t(on ? 'rewards.on' : 'rewards.off')}</Badge>
                  <p className="text-slate-600">
                    {[
                      p.kind === 'PERCENT' ? `${p.value}%${p.maxDiscount ? ` (${t('rewards.upTo', { amount: withCurrency(p.maxDiscount) })})` : ''}` : withCurrency(p.value),
                      p.minOrder > 0 && t('rewards.from', { amount: withCurrency(p.minOrder) }),
                      p.firstOrderOnly && t('rewards.firstOnly'),
                      p.endsOn && t('rewards.until', { date: date(p.endsOn) }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-xs text-slate-500">{t('rewards.used', { n: p.maxUses ? `${p.uses}/${p.maxUses}` : p.uses, amount: withCurrency(p.given) })}</p>
                </div>
                {canEdit && (
                  <div className="flex shrink-0">
                    <IconButton label={t('rewards.editCode')} onClick={() => open(p)}>
                      <Pencil className="size-4" />
                    </IconButton>
                    <IconButton label={t('common.delete')} onClick={() => del.mutate(p.id)}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title={t('rewards.friends')}>
        <fieldset disabled={!canEdit} className="space-y-4">
          <p className="text-sm text-slate-600">{t('rewards.friendsHint')}</p>
          <Switch checked={r.enabled} onChange={(enabled) => set({ referral: { ...r, enabled } })} label={t('rewards.friendsOn')} />
          {r.enabled && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('rewards.friendGets', { currency: currencySymbol() })}>
                <MoneyInput value={r.friend} onChange={(v) => set({ referral: { ...r, friend: Number(v) } })} />
              </Field>
              <Field label={t('rewards.customerGets', { currency: currencySymbol() })}>
                <MoneyInput value={r.reward} onChange={(v) => set({ referral: { ...r, reward: Number(v) } })} />
              </Field>
              <Field label={t('rewards.minOrder', { currency: currencySymbol() })}>
                <MoneyInput value={r.minOrder} onChange={(v) => set({ referral: { ...r, minOrder: Number(v) } })} />
              </Field>
            </div>
          )}
        </fieldset>
      </Card>

      <Card title={t('rewards.promise')}>
        <fieldset disabled={!canEdit} className="space-y-4">
          <p className="text-sm text-slate-600">{t('rewards.promiseHint')}</p>
          <Switch checked={a.lateCredit > 0} onChange={(on) => set({ lateCredit: on ? shopCurrencyInfo().scale / 2 : 0 })} label={t('rewards.promiseOn')} />
          {a.lateCredit > 0 && (
            <Field label={t('rewards.lateCredit', { currency: currencySymbol() })} className="max-w-xs">
              <MoneyInput value={a.lateCredit} onChange={(v) => set({ lateCredit: Number(v) })} />
            </Field>
          )}
        </fieldset>
      </Card>
      {canEdit && (
        <Button loading={save.isPending} onClick={() => save.mutate(s)}>
          {t('common.save')}
        </Button>
      )}

      <Modal
        open={!!promo}
        onClose={() => setPromo(null)}
        title={promo?.id ? t('rewards.editCode') : t('rewards.addCode')}
        footer={
          <Button loading={savePromo.isPending} onClick={() => promo && savePromo.mutate(promo)}>
            {t('common.save')}
          </Button>
        }
      >
        {promo && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('rewards.code')}>
              <Input className="font-mono uppercase" maxLength={20} value={promo.code} onChange={(e) => setPromo({ ...promo, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label={t('rewards.kind')}>
              <Select value={promo.kind} onChange={(e) => setPromo({ ...promo, kind: e.target.value as PromoInput['kind'] })}>
                <option value="PERCENT">{t('rewards.percent')}</option>
                <option value="AMOUNT">{t('rewards.amount', { currency: currencySymbol() })}</option>
              </Select>
            </Field>
            <Field label={promo.kind === 'PERCENT' ? t('rewards.percent') : t('rewards.amount', { currency: currencySymbol() })}>
              <Input inputMode="decimal" value={promo.value} onChange={(e) => setPromo({ ...promo, value: e.target.value.replace(/[^\d.]/g, '') as unknown as number })} />
            </Field>
            {promo.kind === 'PERCENT' && (
              <Field label={t('rewards.maxDiscount', { currency: currencySymbol() })}>
                <Input type="number" min={0} step="0.1" value={promo.maxDiscount ?? ''} onChange={(e) => setPromo({ ...promo, maxDiscount: opt(e.target.value) })} />
              </Field>
            )}
            <Field label={t('rewards.minOrder', { currency: currencySymbol() })}>
              <Input type="number" min={0} step="0.1" value={promo.minOrder || ''} onChange={(e) => setPromo({ ...promo, minOrder: Number(e.target.value) })} />
            </Field>
            <Field label={t('rewards.maxUses')}>
              <Input type="number" min={1} value={promo.maxUses ?? ''} onChange={(e) => setPromo({ ...promo, maxUses: opt(e.target.value) })} />
            </Field>
            <Field label={t('rewards.endsOn')}>
              <Input type="date" value={promo.endsOn ?? ''} onChange={(e) => setPromo({ ...promo, endsOn: e.target.value || null })} />
            </Field>
            <div className="space-y-3 sm:col-span-2">
              <Switch checked={promo.firstOrderOnly} onChange={(firstOrderOnly) => setPromo({ ...promo, firstOrderOnly })} label={t('rewards.firstOnly')} />
              <Switch checked={promo.isActive} onChange={(isActive) => setPromo({ ...promo, isActive })} label={t('rewards.on')} />
              {savePromo.error && <ErrorBox error={savePromo.error} />}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
