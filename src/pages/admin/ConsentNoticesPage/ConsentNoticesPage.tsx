import { useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ConsentNotice } from '@kineticflux/shared-dto/consent/consentNotice.entity';
import { ConsentNoticeStatusENUM } from '@kineticflux/shared-dto/enums/consent.enum';
import {
  PageHeader,
  PrimaryButton,
  IconButton,
  StatusBadge,
  ConfirmDialog,
  Dropdown,
  DropdownButton,
  DropdownMenu,
  DropdownItem,
  DataTable,
  type DataTableColumn,
  RefreshFailed,
} from '@/components/ui';
import {
  useAdminConsentNotices,
  useConsentNoticeAction,
  type ConsentNoticeLifecycleAction,
} from '@/api/admin-consent/useAdminConsentNotices';
import { useAlertStore } from '@/stores/alertStore';
import { NoticeFormDialog } from './NoticeFormDialog';
import { AcksDialog } from './AcksDialog';

const STATUS_INTENT: Record<ConsentNoticeStatusENUM, 'neutral' | 'success' | 'warning'> = {
  [ConsentNoticeStatusENUM.DRAFT]: 'neutral',
  [ConsentNoticeStatusENUM.ACTIVE]: 'success',
  [ConsentNoticeStatusENUM.ARCHIVED]: 'warning',
};

const ACTION_TOAST_KEY: Record<ConsentNoticeLifecycleAction, string> = {
  publish: 'admin.toast.published',
  'bump-version': 'admin.toast.versionBumped',
  archive: 'admin.toast.archived',
};

export function ConsentNoticesPage() {
  const { t } = useTranslation(['consent', 'admin', 'common']);
  const pushAlert = useAlertStore((s) => s.push);
  const query = useAdminConsentNotices();
  const { data, isLoading, isError } = query;
  const action = useConsentNoticeAction();

  const [formOpen, setFormOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<ConsentNotice | null>(null);
  const [bumpTarget, setBumpTarget] = useState<ConsentNotice | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ConsentNotice | null>(null);
  const [acksTarget, setAcksTarget] = useState<ConsentNotice | null>(null);

  function openCreate() {
    setEditingNotice(null);
    setFormOpen(true);
  }
  function openEdit(notice: ConsentNotice) {
    setEditingNotice(notice);
    setFormOpen(true);
  }
  function runAction(notice: ConsentNotice, act: ConsentNoticeLifecycleAction) {
    action.mutate(
      { noticeId: notice.noticeId, action: act },
      { onSuccess: () => pushAlert({ variant: 'success', title: t(ACTION_TOAST_KEY[act]) }) },
    );
  }

  const columns: DataTableColumn<ConsentNotice>[] = [
    {
      key: 'key',
      label: t('admin.fields.key'),
      render: (n) => <span className="font-mono text-xs text-muted-fg">{n.key}</span>,
    },
    { key: 'title', label: t('admin.fields.title'), render: (n) => <span className="font-medium text-fg">{n.title}</span> },
    {
      key: 'gate',
      label: t('admin.fields.gateType'),
      render: (n) => (
        <div className="flex flex-col">
          <span>{t(`admin.gateType.${n.gateType}`)}</span>
          {n.featureKey && <span className="text-xs text-muted-fg">{t(`admin.featureKey.${n.featureKey}`)}</span>}
        </div>
      ),
    },
    { key: 'ackMode', label: t('admin.fields.ackMode'), render: (n) => <span>{t(`admin.ackMode.${n.ackMode}`)}</span> },
    { key: 'frequency', label: t('admin.fields.frequency'), render: (n) => <span>{t(`admin.frequency.${n.frequency}`)}</span> },
    { key: 'version', label: t('admin.fields.version'), render: (n) => <span>{n.version}</span> },
    {
      key: 'status',
      label: t('admin.fields.status'),
      render: (n) => <StatusBadge intent={STATUS_INTENT[n.status]}>{t(`admin.status.${n.status}`)}</StatusBadge>,
    },
    {
      key: 'actions',
      label: '',
      className: 'w-10',
      render: (n) => (
        <Dropdown>
          <DropdownButton as={IconButton} aria-label={t('admin.actionsAriaLabel')}>
            <MoreHorizontal className="h-4 w-4" data-slot="icon" />
          </DropdownButton>
          <DropdownMenu>
            <DropdownItem onClick={() => openEdit(n)}>{t('admin.edit')}</DropdownItem>
            {n.status === ConsentNoticeStatusENUM.DRAFT && (
              <DropdownItem onClick={() => runAction(n, 'publish')}>{t('admin.publish')}</DropdownItem>
            )}
            {n.status === ConsentNoticeStatusENUM.ACTIVE && (
              <DropdownItem onClick={() => setBumpTarget(n)}>{t('admin.bumpVersion')}</DropdownItem>
            )}
            {n.status !== ConsentNoticeStatusENUM.ARCHIVED && (
              <DropdownItem onClick={() => setArchiveTarget(n)}>{t('admin.archive')}</DropdownItem>
            )}
            <DropdownItem onClick={() => setAcksTarget(n)}>{t('admin.viewAcks')}</DropdownItem>
          </DropdownMenu>
        </Dropdown>
      ),
    },
  ];

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={t('admin.title')}
        description={t('admin.pageSubtitle')}
        actions={
          <PrimaryButton type="button" onClick={openCreate}>
            {t('admin.create')}
          </PrimaryButton>
        }
      />

      <RefreshFailed query={query} />
      {isError && !data ? (
        <div role="alert" className="rounded-md border border-border bg-bg p-4 text-sm text-muted-fg">
          {t('admin.couldNotLoad')}
        </div>
      ) : (
        <DataTable<ConsentNotice>
          columns={columns}
          rows={data ?? []}
          rowKey={(n) => n.noticeId}
          isLoading={isLoading}
          emptyState={t('admin.noNotices')}
        />
      )}

      <NoticeFormDialog
        key={editingNotice?.noticeId ?? 'create'}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        notice={editingNotice}
      />

      {acksTarget && (
        <AcksDialog key={acksTarget.noticeId} open onClose={() => setAcksTarget(null)} notice={acksTarget} />
      )}

      <ConfirmDialog
        open={bumpTarget !== null}
        onClose={() => setBumpTarget(null)}
        onConfirm={() => {
          if (bumpTarget) runAction(bumpTarget, 'bump-version');
          setBumpTarget(null);
        }}
        title={t('admin.bumpVersion')}
        description={t('admin.bumpVersionConfirm')}
        confirmLabel={t('admin.bumpVersion')}
        cancelLabel={t('common:actions.cancel')}
        busy={action.isPending}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) runAction(archiveTarget, 'archive');
          setArchiveTarget(null);
        }}
        title={t('admin.archive')}
        description={t('admin.archiveConfirm')}
        confirmLabel={t('admin.archive')}
        cancelLabel={t('common:actions.cancel')}
        danger
        busy={action.isPending}
      />
    </div>
  );
}
