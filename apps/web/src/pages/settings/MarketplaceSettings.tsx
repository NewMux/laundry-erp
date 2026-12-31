import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Copy, ExternalLink, Pencil, Plus, Printer, Star, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { bhDate, offerRunning, type ListingContent, type ListingStatus, type OfferInput } from '@laundry/shared';
import { renderPosterHtml } from '@laundry/shared/print';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date } from '../../lib/format';
import { printHtml } from '../../lib/print';
import { Badge, Button, Card, ErrorBox, Field, IconButton, Input, Loading, Modal, Select, Switch, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast';

export const LISTING_COLOR: Record<ListingStatus, string> = { OFF: 'gray', PENDING: 'amber', LIVE: 'green', CHANGES_PENDING: 'amber', REJECTED: 'red' };
const EMPTY: ListingContent = { area: '', serves: [], tagline: '', taglineAr: '', about: '', aboutAr: '' };
const NEW_OFFER: OfferInput = { title: '', titleAr: '', details: '', detailsAr: '', startsOn: null, endsOn: null, isActive: true };

type Area = { id: string; en: string };
type Offer = OfferInput & { id: string };
type Data = {
  listing: { enabled: boolean; status: ListingStatus; draft: ListingContent | null; live: ListingContent | null; rejectReason: string | null; visible: boolean };
  appEnabled: boolean;
  code: string | null;
  pageUrl: string | null;
  offers: Offer[];
  rating: { average: number; count: number };
  reviews: { id: string; name: string; rating: number; comment: string; reply: string | null; hidden: boolean; createdAt: string }[];
  areas: Area[];
};

export const Stars = ({ n }: { n: number }) => (
  <span className="inline-flex text-amber-500" role="img" aria-label={`${n}/5`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Star key={i} className={clsx('size-4', i <= n && 'fill-current')} />
    ))}
  </span>
);

/** The laundry's marketplace page as its owner manages it: listing text, web page and QR, offers and reviews. */
export default function MarketplaceSettings() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const { can, readOnly, me } = useAuth();
  const canEdit = can('settings', 'edit') && !readOnly;
  const q = useQuery({ queryKey: ['marketplace'], queryFn: () => api.get<Data>('/api/marketplace') });
  const [v, setV] = useState<ListingContent>(EMPTY);
  const [enabled, setEnabled] = useState(false);
  const [offer, setOffer] = useState<(OfferInput & { id?: string }) | null>(null);
  const listing = q.data?.listing;
  // Start from the saved page once; refreshing offers or reviews must not wipe what is being typed.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!listing || loaded) return;
    setV(listing.draft ?? EMPTY);
    setEnabled(listing.enabled);
    setLoaded(true);
  }, [listing, loaded]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['marketplace'] });
  const done = () => {
    toast.success(t('common.saved'));
    void refresh();
  };
  const save = useMutation({ mutationFn: () => api.put('/api/marketplace/listing', { enabled, content: v }), onSuccess: done });
  const saveOffer = useMutation({
    mutationFn: ({ id, ...body }: OfferInput & { id?: string }) => (id ? api.put(`/api/marketplace/offers/${id}`, body) : api.post('/api/marketplace/offers', body)),
    onSuccess: () => {
      setOffer(null);
      done();
    },
  });
  const delOffer = useMutation({ mutationFn: (id: string) => api.del(`/api/marketplace/offers/${id}`), onSuccess: done, onError: (e) => toast.error(e) });

  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data || !listing) return <Loading />;
  const d = q.data;
  const set = (patch: Partial<ListingContent>) => setV({ ...v, ...patch });
  const url = listing.visible ? d.pageUrl : null;
  const poster = () =>
    url && void printHtml(renderPosterHtml({ name: me?.tenant?.name ?? '', url, code: d.code ?? '', scan: t('marketplace.posterScan'), scanAr: t('marketplace.posterScanAr') }));
  const today = bhDate();
  const offerState = (o: Offer) => (!o.isActive ? 'off' : offerRunning(o, today) ? 'on' : o.endsOn && o.endsOn < today ? 'ended' : 'later');

  return (
    <div className="space-y-4">
      <Card title={t('marketplace.title')} actions={<Badge color={LISTING_COLOR[listing.status]}>{t(`marketplace.status.${listing.status}`)}</Badge>}>
        <fieldset disabled={!canEdit} className="space-y-4">
          <p className="text-sm text-slate-600">{t('marketplace.intro')}</p>
          <p className="rounded-lg bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
            {listing.rejectReason && <span className="mb-1 block font-medium text-red-700">{t('marketplace.rejected', { reason: listing.rejectReason })}</span>}
            {listing.status === 'LIVE' && !listing.visible ? t('marketplace.notVisible') : t(`marketplace.statusHint.${listing.status}`)}
          </p>
          <Switch checked={enabled} disabled={!d.appEnabled && !enabled} onChange={setEnabled} label={t('marketplace.enabled')} />
          {!d.appEnabled && <p className="text-sm text-amber-700">{t('marketplace.appOff')}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('marketplace.area')}>
              <Select value={v.area} onChange={(e) => set({ area: e.target.value, serves: v.serves.filter((x) => x !== e.target.value) })}>
                <option value="">{t('marketplace.chooseArea')}</option>
                {d.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.en}
                  </option>
                ))}
              </Select>
            </Field>
            <div />
            <Field label={t('marketplace.tagline')} hint={t('marketplace.taglineHint')}>
              <Input maxLength={80} value={v.tagline} onChange={(e) => set({ tagline: e.target.value })} />
            </Field>
            <Field label={t('marketplace.taglineAr')}>
              <Input dir="rtl" maxLength={80} value={v.taglineAr} onChange={(e) => set({ taglineAr: e.target.value })} />
            </Field>
            <Field label={t('marketplace.about')}>
              <Textarea rows={4} maxLength={600} value={v.about} onChange={(e) => set({ about: e.target.value })} />
            </Field>
            <Field label={t('marketplace.aboutAr')}>
              <Textarea dir="rtl" rows={4} maxLength={600} value={v.aboutAr} onChange={(e) => set({ aboutAr: e.target.value })} />
            </Field>
          </div>
          <div>
            <div className="text-sm font-medium">{t('marketplace.serves')}</div>
            <p className="mb-2 text-xs text-slate-500">{t('marketplace.servesHint')}</p>
            <div className="flex flex-wrap gap-1.5">
              {d.areas
                .filter((a) => a.id !== v.area)
                .map((a) => {
                  const on = v.serves.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ serves: on ? v.serves.filter((x) => x !== a.id) : [...v.serves, a.id] })}
                      className={clsx('rounded-full px-3 py-1 text-sm ring-1', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}
                    >
                      {a.en}
                    </button>
                  );
                })}
            </div>
          </div>
          <p className="text-xs text-slate-500">{t('marketplace.pricesNote')}</p>
          {save.error && <ErrorBox error={save.error} />}
          {canEdit && (
            <Button loading={save.isPending} onClick={() => save.mutate()}>
              {t('common.save')}
            </Button>
          )}
        </fieldset>
      </Card>

      <Card title={t('marketplace.web')}>
        {url ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{t('marketplace.webHint')}</p>
            <div className="break-all font-mono text-sm text-brand-700">{url}</div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={<ExternalLink className="size-4" />} onClick={() => window.open(url, '_blank', 'noopener')}>
                {t('marketplace.openPage')}
              </Button>
              <Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => navigator.clipboard.writeText(url).then(() => toast.success(t('marketplace.copied')), (e) => toast.error(e))}>
                {t('marketplace.copyLink')}
              </Button>
              <Button variant="secondary" icon={<Printer className="size-4" />} onClick={poster}>
                {t('marketplace.printPoster')}
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600">{t('marketplace.webWhenLive')}</p>
        )}
      </Card>

      <Card title={t('marketplace.offers')} actions={canEdit ? <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setOffer(NEW_OFFER)}>{t('marketplace.addOffer')}</Button> : undefined}>
        <p className="mb-3 text-sm text-slate-600">{t('marketplace.offersHint')}</p>
        {d.offers.length === 0 && <p className="text-sm text-slate-500">{t('marketplace.noOffers')}</p>}
        <ul className="divide-y divide-slate-100">
          {d.offers.map((o) => (
            <li key={o.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <span className="font-medium">{o.title}</span> <Badge color={offerState(o) === 'on' ? 'green' : 'gray'}>{t(`marketplace.offerState.${offerState(o)}`)}</Badge>
                {o.details && <p className="text-sm text-slate-600">{o.details}</p>}
                {(o.startsOn || o.endsOn) && (
                  <p className="text-xs text-slate-500">
                    {o.startsOn ? date(o.startsOn) : '…'} – {o.endsOn ? date(o.endsOn) : '…'}
                  </p>
                )}
              </div>
              {canEdit && (
                <div className="flex shrink-0">
                  <IconButton label={t('marketplace.editOffer')} onClick={() => setOffer(o)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton label={t('common.delete')} onClick={() => delOffer.mutate(o.id)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title={t('marketplace.reviews')} actions={d.rating.count > 0 ? <span className="text-sm text-slate-600">{t('marketplace.ratingSummary', { average: d.rating.average.toFixed(1), total: d.rating.count })}</span> : undefined}>
        {d.reviews.length === 0 && <p className="text-sm text-slate-500">{t('marketplace.noReviews')}</p>}
        <ul className="divide-y divide-slate-100">
          {d.reviews.map((r) => (
            <ReviewRow key={r.id} r={r} canEdit={canEdit} onSaved={done} />
          ))}
        </ul>
      </Card>

      <Modal
        open={!!offer}
        onClose={() => setOffer(null)}
        title={offer?.id ? t('marketplace.editOffer') : t('marketplace.addOffer')}
        footer={
          <Button loading={saveOffer.isPending} onClick={() => offer && saveOffer.mutate({ id: offer.id, title: offer.title, titleAr: offer.titleAr, details: offer.details, detailsAr: offer.detailsAr, startsOn: offer.startsOn || null, endsOn: offer.endsOn || null, isActive: offer.isActive })}>
            {t('common.save')}
          </Button>
        }
      >
        {offer && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('marketplace.offerTitle')}>
              <Input maxLength={60} value={offer.title} onChange={(e) => setOffer({ ...offer, title: e.target.value })} />
            </Field>
            <Field label={t('marketplace.offerTitleAr')}>
              <Input dir="rtl" maxLength={60} value={offer.titleAr} onChange={(e) => setOffer({ ...offer, titleAr: e.target.value })} />
            </Field>
            <Field label={t('marketplace.offerDetails')}>
              <Textarea rows={2} maxLength={200} value={offer.details} onChange={(e) => setOffer({ ...offer, details: e.target.value })} />
            </Field>
            <Field label={t('marketplace.offerDetailsAr')}>
              <Textarea dir="rtl" rows={2} maxLength={200} value={offer.detailsAr} onChange={(e) => setOffer({ ...offer, detailsAr: e.target.value })} />
            </Field>
            <Field label={t('marketplace.startsOn')}>
              <Input type="date" value={offer.startsOn ?? ''} onChange={(e) => setOffer({ ...offer, startsOn: e.target.value || null })} />
            </Field>
            <Field label={t('marketplace.endsOn')}>
              <Input type="date" value={offer.endsOn ?? ''} onChange={(e) => setOffer({ ...offer, endsOn: e.target.value || null })} />
            </Field>
            <Switch checked={offer.isActive} onChange={(isActive) => setOffer({ ...offer, isActive })} label={t('marketplace.offerActive')} />
            {saveOffer.error && <ErrorBox error={saveOffer.error} />}
          </div>
        )}
      </Modal>
    </div>
  );
}

function ReviewRow({ r, canEdit, onSaved }: { r: Data['reviews'][number]; canEdit: boolean; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.put(`/api/marketplace/reviews/${r.id}/reply`, { reply: text ?? '' }),
    onSuccess: () => {
      setText(null);
      onSaved();
    },
    onError: (e) => toast.error(e),
  });
  return (
    <li className="space-y-1 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Stars n={r.rating} />
        <span className="font-medium">{r.name || t('marketplace.customer')}</span>
        <span className="text-slate-500">{date(r.createdAt)}</span>
        {r.hidden && <Badge>{t('marketplace.hiddenReview')}</Badge>}
      </div>
      {r.comment && <p dir="auto" className="whitespace-pre-line text-sm">{r.comment}</p>}
      {text === null ? (
        <>
          {r.reply && <p dir="auto" className="border-s-2 border-slate-200 ps-3 text-sm text-slate-600">{r.reply}</p>}
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setText(r.reply ?? '')}>
              {t('marketplace.reply')}
            </Button>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <Textarea dir="auto" rows={2} maxLength={400} aria-label={t('marketplace.replyPlaceholder')} placeholder={t('marketplace.replyPlaceholder')} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
              {t('common.save')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
