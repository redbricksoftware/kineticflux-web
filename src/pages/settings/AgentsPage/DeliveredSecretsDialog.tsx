import { useTranslation } from 'react-i18next';
import { useDeliveredSecrets } from '@/api/agents/agentSecrets';
import { AppLink, Banner, FormDialog, LoadFailed, LoadingState, PrimaryButton, RefreshFailed, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui';
import { dateTimeOrNull } from '@/lib/format/dateTime';

export interface DeliveredTo {
  agentId: string;
  name: string;
  /** What was just done to the agent: a revoke does not take back what it already has. */
  after?: 'revoke' | 'delete';
}

/** The names of what an agent has received, with those of connections (D16). Never the values. */
export function DeliveredSecretsDialog({ orgId, to, onClose }: { orgId: string; to: DeliveredTo; onClose: () => void }) {
  const { t } = useTranslation('settings');
  const query = useDeliveredSecrets(orgId, to.agentId);
  const secrets = query.data;

  return (
    <FormDialog
      open
      onClose={onClose}
      size="3xl"
      title={t('agents.delivered.title', { name: to.name })}
      footer={<PrimaryButton onClick={onClose}>{t('agents.delivered.close')}</PrimaryButton>}
    >
      <div className="space-y-4">
        {to.after && (secrets?.length !== 0) && <Banner intent="warning">{t('agents.delivered.changeThem')}</Banner>}
        {query.isPending && <LoadingState label={t('state.loading')} />}
        {query.isError && !secrets && <LoadFailed query={query} title={t('agents.delivered.couldNotLoad')} />}
        <RefreshFailed query={query} />
        {secrets?.length === 0 && <p className="text-sm">{t('agents.delivered.none')}</p>}
        {secrets && secrets.length > 0 && (
          <Table dense>
            <TableHead>
              <TableRow>
                {(['name', 'first', 'last', 'count', 'run'] as const).map((column) => (
                  <TableHeader key={column}>{t(`agents.delivered.column.${column}`)}</TableHeader>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {secrets.map((secret) => (
                <TableRow key={secret.secretRefId}>
                  <TableCell>{secret.name ?? t('agents.delivered.deleted', { id: secret.secretRefId })}</TableCell>
                  <TableCell>{dateTimeOrNull(secret.firstDeliveredAt)}</TableCell>
                  <TableCell>{dateTimeOrNull(secret.lastDeliveredAt)}</TableCell>
                  <TableCell>{secret.deliveries}</TableCell>
                  <TableCell>
                    {secret.lastFlowRunId && <AppLink href={`/organizations/${orgId}/runs/${secret.lastFlowRunId}/inspect`}>{t('agents.delivered.openRun')}</AppLink>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </FormDialog>
  );
}
