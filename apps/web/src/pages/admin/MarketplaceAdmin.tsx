import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CURRENCIES, areaById, formatMobile, whatsappLink, type ListingContent, type ListingStatus } from '@laundry/shared';
import { api } from '../../lib/api';
import { date } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Field, Loading, Modal, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast';
import { LISTING_COLOR, Stars } from '../settings/MarketplaceSettings';

type Listing = { tenantId: string; name: string; nameAr: string | null; code: string | null; status: ListingStatus; draft: ListingContent | null; live: ListingContent | null; submittedAt: string | null; rejectReason: string | null; visible: boolean };
type Data = {
  listings: Listing[];
  reviews: { id: string; shop: string; rating: number; comment: string; hidden: boolean; reports: number; createdAt: string }[];
  closing: { id: string; name: string; phone: string | null; closeRequestedAt: string }[];
  requests: { id: string; shopName: string; ownerName: string; phone: string; country: string; area: string | null; createdAt: string }[];
};

export const useMarketplaceAdmin = () => useQuery({ queryKey: ['platform-marketplace'], queryFn: () => api.get<Data>('/api/platform/marketplace') });

const countryName = (id: string) => Object.values(CURRENCIES).find((c) => c.country.iso === id)?.country.name.en ?? id;
const areaName = (id: string) => areaById(id)?.en ?? id;

function Content({ title, c }: { title: string; c: ListingContent }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 rounded-lg p-3 text-sm ring-1 ring-slate-200">
      <div className="mb-1 text-xs font-medium text-slate-500">{title}</div>
      <p className="font-medium">{c.tagline}</p>
      {c.taglineAr && <p dir="rtl" className="font-medium">{c.taglineAr}</p>}
      <p className="text-slate-600">{areaName(c.area)}{c.serves.length > 0 && ` · ${t('admin.serves')}: ${c.serves.map(areaName).join(', ')}`}</p>
      {c.about && <p className="mt-1 whitespace-pre-line">{c.about}</p>}
      {c.aboutAr && <p dir="rtl" className="mt-1 whitespace-pre-line">{c.aboutAr}</p>}
    </div>
  );
}

/** Ghassla's side of the marketplace: approve pages, handle reported reviews, answer account requests. */
export function MarketplaceAdmin() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useMarketplaceAdmin();
  const [back, setBack] = useState<{ l: Listing; takeDown: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const opts = {
    onSuccess: () => {
      toast.success(t('common.saved'));
      setBack(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['platform-marketplace'] });
    },
    onError: (e: unknown) => {
      toast.error(e);
      void qc.invalidateQueries({ queryKey: ['platform-marketplace'] });
    },
  };
  const approve = useMutation({ mutationFn: (l: Listing) => api.post(`/api/platform/marketplace/${l.tenantId}/approve`, { submittedAt: l.submittedAt }), ...opts });
  const reject = useMutation({ mutationFn: () => api.post(`/api/platform/marketplace/${back!.l.tenantId}/reject`, { reason, takeDown: back!.takeDown }), ...opts });
  const review = useMutation({ mutationFn: (r: { id: string; hidden: boolean }) => api.patch(`/api/platform/reviews/${r.id}`, { hidden: r.hidden }), ...opts });
  const handled = useMutation({ mutationFn: (id: string) => api.post(`/api/platform/signup-requests/${id}/done`), ...opts });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  const d = q.data;
  return (
    <div className="space-y-4">
      {d.closing.length > 0 && (
        <Card title={t('admin.closing')}>
          <p className="text-sm text-slate-500">{t('admin.closingHint')}</p>
          <ul className="divide-y divide-slate-100">
            {d.closing.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium bidi">{c.name}</span>
                <span className="text-sm text-slate-600">
                  {c.phone && <bdi dir="ltr">{c.phone}</bdi>} · {date(c.closeRequestedAt)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title={t('admin.listings')}>
        {d.listings.length === 0 && <p className="text-sm text-slate-500">{t('admin.noListings')}</p>}
        <ul className="divide-y divide-slate-100">
          {d.listings.map((l) => (
            <li key={l.tenantId} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold bidi">{l.name}</span>
                {l.nameAr && <span className="text-slate-600 bidi">{l.nameAr}</span>}
                <Badge color={LISTING_COLOR[l.status]}>{t(`marketplace.status.${l.status}`)}</Badge>
                {l.visible && l.code && (
                  <a className="text-sm text-brand-700 underline" href={`/l/${l.code}`} target="_blank" rel="noopener">
                    {t('marketplace.openPage')}
                  </a>
                )}
              </div>
              {(l.submittedAt || l.live) && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {l.submittedAt && l.draft && <Content title={t('admin.waitingVersion')} c={l.draft} />}
                  {l.live && <Content title={t('admin.approvedNow')} c={l.live} />}
                </div>
              )}
              {l.rejectReason && <p className="text-sm text-slate-600">{t('marketplace.rejected', { reason: l.rejectReason })}</p>}
              <div className="flex flex-wrap gap-2">
                {l.submittedAt && (
                  <>
                    <Button size="sm" loading={approve.isPending && approve.variables?.tenantId === l.tenantId} onClick={() => approve.mutate(l)}>
                      {t('admin.approve')}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setBack({ l, takeDown: false })}>
                      {t('admin.sendBack')}
                    </Button>
                  </>
                )}
                {l.live && (
                  <Button size="sm" variant="ghost" onClick={() => setBack({ l, takeDown: true })}>
                    {t('admin.takeDown')}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card title={t('admin.requests')}>
        <p className="mb-2 text-sm text-slate-600">{t('admin.requestsHint')}</p>
        {d.requests.length === 0 && <p className="text-sm text-slate-500">{t('admin.noRequests')}</p>}
        <ul className="divide-y divide-slate-100">
          {d.requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <span className="font-medium bidi">{r.shopName}</span> · {r.ownerName} ·{' '}
                <a className="text-brand-700 underline" href={whatsappLink(r.phone, '')} target="_blank" rel="noopener">
                  {formatMobile(r.phone)}
                </a>
                {` · ${countryName(r.country)}`}{r.area && ` · ${areaName(r.area)}`} · {date(r.createdAt)}
              </span>
              <Button size="sm" variant="secondary" onClick={() => handled.mutate(r.id)}>
                {t('admin.markDone')}
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <Card title={t('admin.reviewsReported')}>
        {d.reviews.length === 0 && <p className="text-sm text-slate-500">{t('admin.noReported')}</p>}
        <ul className="divide-y divide-slate-100">
          {d.reviews.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
              <div className="min-w-0">
                <Stars n={r.rating} /> <span className="font-medium bidi">{r.shop}</span> <span className="text-slate-500">{t('admin.reports', { n: r.reports })}</span> {r.hidden && <Badge>{t('marketplace.hiddenReview')}</Badge>}
                {r.comment && <p dir="auto" className="whitespace-pre-line">{r.comment}</p>}
              </div>
              <div className="flex gap-2">
                {!r.hidden && (
                  <Button size="sm" onClick={() => review.mutate({ id: r.id, hidden: true })}>
                    {t('admin.hide')}
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => review.mutate({ id: r.id, hidden: false })}>
                  {r.hidden ? t('admin.show') : t('admin.keep')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Modal
        open={!!back}
        onClose={() => setBack(null)}
        title={back?.takeDown ? t('admin.takeDown') : t('admin.sendBack')}
        footer={
          <Button disabled={reason.trim().length < 3} loading={reject.isPending} onClick={() => reject.mutate()}>
            {back?.takeDown ? t('admin.takeDown') : t('admin.sendBack')}
          </Button>
        }
      >
        <Field label={t('admin.reason')}>
          <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}
