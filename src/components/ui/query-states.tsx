import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isRefusal } from '@/lib/httpError';
import { SecondaryButton } from './buttons';
import { Banner } from './feedback';
import { ErrorState } from './page';

/**
 * What a page shows when a request fails. A query that has data keeps it when a later request
 * fails (a poll, the next page), although its `isError` is true then. So the page may only make way for the
 * error when there is no data (web-052-07, web-053-01, web-920-02).
 */
interface Query {
  data: unknown;
  isError: boolean;
  error?: unknown;
  isFetching?: boolean;
  refetch: () => unknown;
}

interface PagedQuery extends Query {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError?: boolean;
  /** The rows are those of the filter before this one. */
  isPlaceholderData?: boolean;
  fetchNextPage: () => unknown;
}

function Retry({ busy, onClick }: { busy?: boolean; onClick: () => unknown }) {
  const { t } = useTranslation('common');
  return (
    <SecondaryButton type="button" disabled={busy} onClick={() => void onClick()}>
      {t('actions.retry')}
    </SecondaryButton>
  );
}

/** In place of the data, when there is none. */
export function LoadFailed({ query, title }: { query: Query; title?: ReactNode }) {
  const { t } = useTranslation('common');
  return <ErrorState title={title ?? t('queryState.error')} description={isRefusal(query.error) ? t('queryState.refused') : undefined} action={<Retry busy={query.isFetching} onClick={query.refetch} />} />;
}

/** Above data that is still shown although it could not be loaded again. */
export function RefreshFailed({ query, children }: { query: Query & Partial<PagedQuery>; children?: ReactNode }) {
  const { t } = useTranslation('common');
  // `LoadMore` says it when it was only the next page, and `RefusedBanner` a refusal.
  if (!query.isError || query.data === undefined || query.isFetchNextPageError || isRefusal(query.error)) return null;
  return <RetryBanner query={query}>{children ?? t('queryState.refreshFailed')}</RetryBanner>;
}

/** A page says itself when it is shown. */
export function RetryBanner({ query, children }: { query: Query; children: ReactNode }) {
  return (
    <Banner intent="warning" role="alert">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{children}</span>
        <Retry busy={query.isFetching} onClick={query.refetch} />
      </div>
    </Banner>
  );
}

/** Below the rows. */
export function LoadMore({ query }: { query: PagedQuery }) {
  const { t } = useTranslation('common');
  if (!query.hasNextPage) return null;
  if (query.isFetchNextPageError && !query.isFetchingNextPage) {
    return (
      <Banner intent="danger" role="alert">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{t('queryState.loadMoreFailed')}</span>
          <Retry onClick={query.fetchNextPage} />
        </div>
      </Banner>
    );
  }
  return (
    <SecondaryButton type="button" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage || query.isPlaceholderData}>
      {query.isFetchingNextPage ? t('status.loading') : t('queryState.loadMore')}
    </SecondaryButton>
  );
}
