import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { formatDateOnly } from '@/i18n/formatters';
import { useAllFlows, type AllFlowsFilters, type PlatformFlowRow } from '@/api/platform/useAllFlows';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

// WEB-PERF-013: the search/org/vendor text filters are debounced before
// joining the committed `filters` object — useAllFlows keys its query on
// `filters` content, so an undebounced commit fired a new server query on
// every keystroke.
const FILTER_DEBOUNCE_MS = 400;
import {
  PageHeader,
  LoadingState,
  EmptyState,
  SecondaryButton,
  StatusBadge,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  AppLink,
  Description,
  Field,
  Label,
  Input,
  Select,
} from '@/components/ui';
import { isUuid } from '@/lib/uuid';
import { LoadFailed, LoadMore, RefreshFailed } from '../queryStates';
import {
  StartImpersonationForm,
  type ImpersonationTargetOrg,
  type ImpersonationTargetUser,
} from '../ImpersonationHistoryPage/StartImpersonationForm';

const flowPath = (row: PlatformFlowRow) => `/platform/flows/${row.organizationId}/${row.flowId}`;

export function FlowsInventoryPage() {
  const { t } = useTranslation('platform');
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const [orgInput, setOrgInput] = useState('');
  const [vendorInput, setVendorInput] = useState('');
  const [isActive, setIsActive] = useState<boolean | undefined>(undefined);
  const [impersonateUser, setImpersonateUser] = useState<ImpersonationTargetUser | null>(null);
  const [impersonateOrg, setImpersonateOrg] = useState<ImpersonationTargetOrg | null>(null);
  const [impersonateOpen, setImpersonateOpen] = useState(false);
  const { data: currentSession } = useImpersonationCurrent();

  const search = useDebouncedValue(searchInput, FILTER_DEBOUNCE_MS);
  const organizationId = useDebouncedValue(orgInput.trim(), FILTER_DEBOUNCE_MS);
  const connectorVendor = useDebouncedValue(vendorInput, FILTER_DEBOUNCE_MS);

  const filters = useMemo<AllFlowsFilters>(
    () => ({
      search: search || undefined,
      // svc compares it with a uuid column, and fails for anything else.
      organizationId: isUuid(organizationId) ? organizationId : undefined,
      connectorVendor: connectorVendor || undefined,
      isActive,
    }),
    [search, organizationId, connectorVendor, isActive],
  );

  const query = useAllFlows(filters);
  const { data, isLoading } = query;

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

  function handleActiveToggle(e: React.ChangeEvent<HTMLSelectElement>) {
    const v = e.target.value;
    setIsActive(v === '' ? undefined : v === 'true');
  }

  function handleRowClick(row: PlatformFlowRow) {
    void navigate(flowPath(row));
  }

  function handleImpersonate(row: PlatformFlowRow) {
    setImpersonateOrg({
      organizationId: row.organizationId,
      name: row.organizationName,
      externalOrgId: row.externalOrgId,
    });
    setImpersonateUser(
      row.lastEditedByUserId && row.lastEditedByEmail
        ? {
            userId: row.lastEditedByUserId,
            emailOrUserName: row.lastEditedByEmail,
            name: row.lastEditedByEmail,
            primaryOrgId: row.organizationId,
            primaryOrgName: row.organizationName,
            orgMembershipCount: 1,
          }
        : null,
    );
    setImpersonateOpen(true);
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('flows.title')} />

      {/* Filter row */}
      <div className="flex flex-wrap gap-2">
        <Field className="w-full sm:w-44">
          <Label className="sr-only">{t('flows.filter.search')}</Label>
          <Input
            type="text"
            placeholder={t('flows.filter.search')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label={t('flows.filter.search')}
          />
        </Field>
        <Field className="w-full sm:w-44">
          <Label className="sr-only">{t('flows.filter.org')}</Label>
          <Input
            type="text"
            placeholder={t('flows.filter.org')}
            value={orgInput}
            onChange={(e) => setOrgInput(e.target.value)}
            aria-label={t('flows.filter.org')}
          />
          {orgInput.trim() !== '' && !isUuid(orgInput.trim()) && <Description className="text-xs">{t('common.wholeId')}</Description>}
        </Field>
        <Field className="w-full sm:w-44">
          <Label className="sr-only">{t('flows.filter.vendor')}</Label>
          <Input
            type="text"
            placeholder={t('flows.filter.vendor')}
            value={vendorInput}
            onChange={(e) => setVendorInput(e.target.value)}
            aria-label={t('flows.filter.vendor')}
          />
        </Field>
        <Field className="w-full sm:w-44">
          <Label className="sr-only">{t('flows.filter.status')}</Label>
          <Select
            onChange={handleActiveToggle}
            aria-label={t('flows.filter.status')}
            value={isActive === undefined ? '' : String(isActive)}
          >
            <option value="">{t('flows.filter.status')}</option>
            <option value="true">{t('flows.row.active')}</option>
            <option value="false">{t('flows.row.inactive')}</option>
          </Select>
        </Field>
      </div>

      <RefreshFailed query={query} />
      {/* Content */}
      {isLoading ? (
        <LoadingState label={t('common.loading')} />
      ) : !data ? (
        <LoadFailed query={query} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('flows.empty')} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('flows.row.organizationHeader')}</TableHeader>
                <TableHeader>{t('flows.row.flowHeader')}</TableHeader>
                <TableHeader>{t('flows.row.statusHeader')}</TableHeader>
                <TableHeader>{t('flows.row.lastRun')}</TableHeader>
                <TableHeader className="text-right">{t('flows.row.actionsHeader')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={`${row.organizationId}-${row.flowId}`}
                  className="cursor-pointer"
                  onClick={() => handleRowClick(row)}
                >
                  <TableCell>
                    <div className="font-medium">{row.organizationName}</div>
                    {row.externalOrgId && (
                      <div className="text-xs text-zinc-500">{row.externalOrgId}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    {/* For the keyboard and for a new tab; a click anywhere else in the row does the same. */}
                    <AppLink href={flowPath(row)} onClick={(e) => e.stopPropagation()}>
                      {row.name}
                    </AppLink>
                  </TableCell>
                  <TableCell>
                    <StatusBadge intent={row.isActive ? 'success' : 'neutral'}>
                      {row.isActive ? t('flows.row.active') : t('flows.row.inactive')}
                    </StatusBadge>
                  </TableCell>
                  <TableCell className="text-zinc-500">
                    {formatDateOnly(row.lastRunAt)}
                    {row.lastRunStatus && (
                      <span className="ml-1 text-xs">({row.lastRunStatus})</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <SecondaryButton
                      type="button"
                      disabled={!!currentSession}
                      title={currentSession ? t('impersonation.startForm.alreadyActive') : t('flows.row.impersonateHint')}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleImpersonate(row);
                      }}
                    >
                      {t('flows.row.impersonate')}
                    </SecondaryButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <LoadMore query={query} />

      <StartImpersonationForm
        open={impersonateOpen}
        onClose={() => setImpersonateOpen(false)}
        prefilledUser={impersonateUser}
        prefilledOrg={impersonateOrg}
      />
    </div>
  );
}
