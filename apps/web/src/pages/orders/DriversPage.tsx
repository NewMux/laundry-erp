import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check, MapPin, Phone, Truck, UserX } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { withCurrency, phone } from '../../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, Tabs } from '../../components/ui';
import { addressText, mapLink, slotText, type HandoverInfo } from '../../components/handover';
import { useToast } from '../../components/toast';

interface Stop {
  id: string;
  kind: 'PICKUP' | 'DELIVERY';
  no: string;
  state: 'WAITING' | 'ON_THE_WAY' | 'COLLECTED';
  customer: string;
  phone: string | null;
  address: HandoverInfo['address'];
  slot: HandoverInfo['pickupSlot'];
  late: boolean;
  pieces: number;
  notes: string | null;
  due: number | null;
  driverId: string | null;
  driverName: string | null;
  mine: boolean;
  tries: number;
}
interface Data {
  stops: Stop[];
  canAssign: boolean;
  drivers: { id: string; name: string; driver: boolean }[];
}
const PAY = ['CASH', 'CARD', 'BENEFIT_PAY'] as const;

/** Pickups and deliveries for whoever drives, and who drives each one. */
export default function DriversPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const { can, readOnly } = useAuth();
  const [tab, setTab] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [handing, setHanding] = useState<Stop | null>(null);
  const [proof, setProof] = useState({ code: '', name: '', payWith: 'CASH' });
  const q = useQuery({ queryKey: ['deliveries'], queryFn: () => api.get<Data>('/api/deliveries'), refetchInterval: 30_000 });
  const act = useMutation({
    mutationFn: ({ id, step, body }: { id: string; step: string; body?: unknown }) => api.post(`/api/deliveries/${id}/${step}`, body ?? {}),
    onSuccess: () => {
      toast.success(t('common.saved'));
      setHanding(null);
    },
    onError: (e) => toast.error(e),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['deliveries'] });
      void qc.invalidateQueries({ queryKey: ['app-orders'] });
    },
  });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  const { stops, canAssign, drivers } = q.data;
  const drive = !readOnly && (can('driving', 'edit') || can('delivery', 'create'));
  const shown = stops.filter((s) => s.kind === tab);
  const go = (id: string, step: string, body?: unknown) => act.mutate({ id, step, body });
  const busy = (id: string, step: string) => act.isPending && act.variables?.id === id && act.variables.step === step;
  const count = (k: Stop['kind']) => stops.filter((s) => s.kind === k).length || undefined;

  return (
    <div className="mx-auto max-w-6xl p-3 md:p-6">
      <PageHeader title={t('drivers.title')} subtitle={t('drivers.hint')} />
      {canAssign && !drivers.some((d) => d.driver) && <p className="mb-3 text-sm text-slate-600">{t('drivers.addHint')}</p>}
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ value: 'PICKUP', label: t('drivers.pickups'), count: count('PICKUP') }, { value: 'DELIVERY', label: t('drivers.deliveries'), count: count('DELIVERY') }]} />
      {!shown.length ? (
        <Empty icon={<Truck className="size-8" />} title={t(tab === 'PICKUP' ? 'drivers.noPickups' : 'drivers.noDeliveries')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((s) => (
            <Card key={s.id} bodyClassName="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{slotText(s.slot)}</span>
                <span className="flex flex-wrap gap-1">
                  {s.late && <Badge color="red">{t('drivers.late')}</Badge>}
                  {s.tries > 0 && <Badge color="amber">{t('drivers.tries', { n: s.tries })}</Badge>}
                  <Badge color={s.state === 'WAITING' ? 'gray' : 'blue'}>{t(`drivers.state.${s.state}`)}</Badge>
                </span>
              </div>
              <div className="text-sm">
                <div>
                  <span className="font-semibold bidi">{s.customer}</span> <span className="text-slate-500">· {s.no} · {t('drivers.pieces', { n: s.pieces })}</span>
                </div>
                {s.address && (
                  <>
                    <div className="text-slate-600 bidi">{addressText(s.address)}</div>
                    {s.address.notes && <div className="text-amber-800 bidi">{s.address.notes}</div>}
                  </>
                )}
                {s.notes && <div className="text-slate-600 bidi">{s.notes}</div>}
                {!!s.due && <div className="mt-1 font-semibold">{t('drivers.collect', { amount: withCurrency(s.due) })}</div>}
              </div>
              <div className="flex flex-wrap gap-4 text-sm font-medium text-brand-700">
                {s.address && (
                  <a className="inline-flex items-center gap-1 hover:underline" href={mapLink(s.address)} target="_blank" rel="noreferrer">
                    <MapPin className="size-4" /> {t('drivers.map')}
                  </a>
                )}
                {s.phone && (
                  <a className="inline-flex items-center gap-1 hover:underline" href={`tel:+${s.phone}`}>
                    <Phone className="size-4" /> {phone(s.phone)}
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                {canAssign && !readOnly ? (
                  <Select className="mr-auto w-auto" aria-label={t('drivers.driver')} value={s.driverId ?? ''} onChange={(e) => go(s.id, 'assign', { driverId: e.target.value || null })}>
                    <option value="">{t('drivers.nobody')}</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="mr-auto text-sm text-slate-500">{s.driverName ?? t('drivers.nobody')}</span>
                )}
                {drive && s.state === 'WAITING' && (
                  <Button size="sm" icon={<Truck className="size-4" />} loading={busy(s.id, 'start')} onClick={() => go(s.id, 'start')}>
                    {t('drivers.start')}
                  </Button>
                )}
                {drive && s.state === 'ON_THE_WAY' && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => go(s.id, 'back')}>
                      {t('drivers.undo')}
                    </Button>
                    <Button size="sm" variant="secondary" icon={<UserX className="size-4" />} loading={busy(s.id, 'missed')} onClick={() => go(s.id, 'missed')}>
                      {t('drivers.missed')}
                    </Button>
                    <Button
                      size="sm"
                      variant="success"
                      icon={<Check className="size-4" />}
                      loading={busy(s.id, 'collected')}
                      onClick={() => {
                        if (s.kind === 'PICKUP') return go(s.id, 'collected');
                        setProof({ code: '', name: '', payWith: 'CASH' });
                        setHanding(s);
                      }}
                    >
                      {t(s.kind === 'PICKUP' ? 'drivers.collected' : 'drivers.delivered')}
                    </Button>
                  </>
                )}
                {s.state === 'COLLECTED' && <span className="text-sm text-slate-600">{t('drivers.bringIn')}</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={!!handing}
        onClose={() => setHanding(null)}
        title={t('drivers.handOver', { name: handing?.customer ?? '' })}
        footer={
          <Button
            variant="success"
            loading={act.isPending}
            disabled={proof.code.length !== 4 && proof.name.trim().length < 2}
            onClick={() => handing && go(handing.id, 'delivered', { code: proof.code || null, name: proof.name.trim() || null, payWith: handing.due ? proof.payWith : null })}
          >
            {handing?.due ? t('drivers.paidAndDelivered', { amount: withCurrency(handing.due) }) : t('drivers.delivered')}
          </Button>
        }
      >
        <div className="space-y-3">
          <Field label={t('drivers.code')} hint={t('drivers.codeHint')}>
            <Input inputMode="numeric" maxLength={4} className="w-32 font-mono text-lg tracking-widest" value={proof.code} onChange={(e) => setProof({ ...proof, code: e.target.value.replace(/\D/g, '') })} />
          </Field>
          <Field label={t('drivers.takenBy')}>
            <Input maxLength={60} value={proof.name} onChange={(e) => setProof({ ...proof, name: e.target.value })} />
          </Field>
          {!!handing?.due && (
            <Field label={t('drivers.paidBy')}>
              <Select value={proof.payWith} onChange={(e) => setProof({ ...proof, payWith: e.target.value })}>
                {PAY.map((p) => (
                  <option key={p} value={p}>
                    {t(`paymentMethod.${p}`)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </Modal>
    </div>
  );
}
