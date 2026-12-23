import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import {
  ConsentAckModeENUM,
  ConsentFeatureKeyENUM,
  ConsentFrequencyENUM,
  ConsentGateTypeENUM,
  ConsentNoticeStatusENUM,
} from '@kineticflux/shared-dto/enums/consent.enum';
import type { ConsentNotice } from '@kineticflux/shared-dto/consent/consentNotice.entity';
import type {
  CreateConsentNoticeDTO,
  UpdateConsentNoticeDTO,
} from '@kineticflux/shared-dto/consent/consentNotice.dto';
import {
  FormDialog,
  CancelButton,
  SaveButton,
  Input,
  Textarea,
  Select,
  Checkbox,
  Field,
  Label,
  Banner,
  NumberInput,
} from '@/components/ui';
import {
  useCreateConsentNotice,
  useUpdateConsentNotice,
} from '@/api/admin-consent/useAdminConsentNotices';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';

// Consent notices target org-level roles only — platform roles (PLATFORM_ADMIN,
// SUPER_ADMIN) don't apply to an org's targetRoles/minAckRole. Mirrors the
// ORG_ROLE_ENUM_VALUES convention in MembersTab.tsx.
const ORG_ROLE_ENUM_VALUES: RoleENUM[] = [
  RoleENUM.VIEWER,
  RoleENUM.MEMBER,
  RoleENUM.OPERATOR,
  RoleENUM.ADMIN,
  RoleENUM.OWNER,
];

// Fields frozen once a notice leaves DRAFT (mirrors
// svc ConsentNoticeService.IMMUTABLE_AFTER_DRAFT exactly) — disabled in the
// form whenever we're editing a non-DRAFT notice so the UI never sends a
// change the server would 400 on.
function isImmutableLocked(notice: ConsentNotice | null): boolean {
  return notice !== null && notice.status !== ConsentNoticeStatusENUM.DRAFT;
}

export interface NoticeFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** null = create mode. */
  notice: ConsentNotice | null;
}

export function NoticeFormDialog(props: NoticeFormDialogProps) {
  // Re-mount on open/target change so form state always starts pristine —
  // matches AddUserModal/ChangeRoleDialog's re-mount-via-key convention.
  if (!props.open) return null;
  return <NoticeFormDialogInner key={props.notice?.noticeId ?? 'create'} {...props} />;
}

function NoticeFormDialogInner({ onClose, notice }: NoticeFormDialogProps) {
  const { t } = useTranslation(['consent', 'admin', 'common']);
  const isEdit = notice !== null;
  const locked = isImmutableLocked(notice);
  const createNotice = useCreateConsentNotice();
  const updateNotice = useUpdateConsentNotice(notice?.noticeId ?? '');
  const pushAlert = useAlertStore((s) => s.push);
  const pending = createNotice.isPending || updateNotice.isPending;

  const [key, setKey] = useState(notice?.key ?? '');
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(notice?.body ?? '');
  const [gateType, setGateType] = useState<ConsentGateTypeENUM>(
    notice?.gateType ?? ConsentGateTypeENUM.APP_WIDE,
  );
  const [featureKey, setFeatureKey] = useState<ConsentFeatureKeyENUM | ''>(notice?.featureKey ?? '');
  const [ackMode, setAckMode] = useState<ConsentAckModeENUM>(
    notice?.ackMode ?? ConsentAckModeENUM.PER_USER,
  );
  const [minAckRole, setMinAckRole] = useState<RoleENUM | ''>(notice?.minAckRole ?? '');
  const [targetRoles, setTargetRoles] = useState<RoleENUM[]>(notice?.targetRoles ?? []);
  const [frequency, setFrequency] = useState<ConsentFrequencyENUM>(
    notice?.frequency ?? ConsentFrequencyENUM.ONCE,
  );
  const [everyTimeTtlHours, setEveryTimeTtlHours] = useState(notice?.everyTimeTtlHours ?? 24);
  const [formError, setFormError] = useState<string | null>(null);

  function onGateTypeChange(next: ConsentGateTypeENUM) {
    setGateType(next);
    // Mirrors ck_consent_notice_feature_coherence / ck_consent_notice_every_time_feature.
    if (next === ConsentGateTypeENUM.APP_WIDE) {
      setFeatureKey('');
      if (frequency === ConsentFrequencyENUM.EVERY_TIME) setFrequency(ConsentFrequencyENUM.ONCE);
    }
  }

  function onAckModeChange(next: ConsentAckModeENUM) {
    setAckMode(next);
    // Mirrors ck_consent_notice_org_min_role.
    if (next === ConsentAckModeENUM.PER_USER) setMinAckRole('');
  }

  function toggleTargetRole(role: RoleENUM, checked: boolean) {
    setTargetRoles((prev) => (checked ? [...prev, role] : prev.filter((r) => r !== role)));
  }

  function handleSubmit() {
    setFormError(null);
    if (gateType === ConsentGateTypeENUM.FEATURE && !featureKey) {
      setFormError(t('admin.form.featureKeyRequired'));
      return;
    }
    if (ackMode === ConsentAckModeENUM.ORG && !minAckRole) {
      setFormError(t('admin.form.minAckRoleRequired'));
      return;
    }

    if (frequency === ConsentFrequencyENUM.EVERY_TIME && Number.isNaN(everyTimeTtlHours)) {
      setFormError(t('common:number.atLeast', { min: 1 }));
      return;
    }

    const shared = {
      title,
      body,
      targetRoles,
      everyTimeTtlHours: frequency === ConsentFrequencyENUM.EVERY_TIME ? everyTimeTtlHours : 24,
    };

    if (isEdit) {
      const payload: UpdateConsentNoticeDTO = { ...shared };
      // The five gate-shape fields are only sent when the notice is still
      // DRAFT — sending them unchanged-but-present on a locked notice would
      // still trip the server's `dto[field] !== row[field]` guard if the
      // value ever drifted, so simplest and safest is to omit them entirely
      // once locked.
      if (!locked) {
        payload.gateType = gateType;
        payload.featureKey = gateType === ConsentGateTypeENUM.FEATURE ? (featureKey as ConsentFeatureKeyENUM) : null;
        payload.ackMode = ackMode;
        payload.minAckRole = ackMode === ConsentAckModeENUM.ORG ? (minAckRole as RoleENUM) : null;
        payload.frequency = frequency;
      }
      updateNotice.mutate(payload, {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('admin.toast.updated') });
          onClose();
        },
      });
    } else {
      const payload: CreateConsentNoticeDTO = {
        key,
        gateType,
        featureKey: gateType === ConsentGateTypeENUM.FEATURE ? (featureKey as ConsentFeatureKeyENUM) : undefined,
        ackMode,
        minAckRole: ackMode === ConsentAckModeENUM.ORG ? (minAckRole as RoleENUM) : undefined,
        frequency,
        ...shared,
      };
      createNotice.mutate(payload, {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('admin.toast.created') });
          onClose();
        },
        onError: (err) => setFormError(messageFor(err, t)),
      });
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title={isEdit ? t('admin.edit') : t('admin.create')}
      description={isEdit ? t('admin.form.editDescription') : t('admin.form.createDescription')}
      size="xl"
      footer={
        <>
          <CancelButton type="button" onClick={onClose} disabled={pending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton type="button" onClick={handleSubmit} disabled={pending}>
            {pending
              ? isEdit
                ? t('common:actions.saving')
                : t('admin.form.creating')
              : isEdit
                ? t('common:actions.save')
                : t('admin.form.createSubmit')}
          </SaveButton>
        </>
      }
    >
      <div className="space-y-4">
        {!isEdit && (
          <Field>
            <Label htmlFor="notice-key">{t('admin.fields.key')}</Label>
            <Input id="notice-key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
          </Field>
        )}
        <Field>
          <Label htmlFor="notice-title">{t('admin.fields.title')}</Label>
          <Input id="notice-title" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </Field>
        <Field>
          <Label htmlFor="notice-body">{t('admin.fields.body')}</Label>
          <Textarea id="notice-body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="notice-gateType">{t('admin.fields.gateType')}</Label>
          <Select
            id="notice-gateType"
            value={gateType}
            disabled={locked}
            onChange={(e) => onGateTypeChange(e.target.value as ConsentGateTypeENUM)}
          >
            {Object.values(ConsentGateTypeENUM).map((v) => (
              <option key={v} value={v}>
                {t(`admin.gateType.${v}`)}
              </option>
            ))}
          </Select>
        </Field>
        {gateType === ConsentGateTypeENUM.FEATURE && (
          <Field>
            <Label htmlFor="notice-featureKey">{t('admin.fields.featureKey')}</Label>
            <Select
              id="notice-featureKey"
              value={featureKey}
              disabled={locked}
              onChange={(e) => setFeatureKey(e.target.value as ConsentFeatureKeyENUM)}
            >
              <option value="" disabled>
                {t('admin.fields.featureKey')}
              </option>
              {Object.values(ConsentFeatureKeyENUM).map((v) => (
                <option key={v} value={v}>
                  {t(`admin.featureKey.${v}`)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field>
          <Label htmlFor="notice-ackMode">{t('admin.fields.ackMode')}</Label>
          <Select
            id="notice-ackMode"
            value={ackMode}
            disabled={locked}
            onChange={(e) => onAckModeChange(e.target.value as ConsentAckModeENUM)}
          >
            {Object.values(ConsentAckModeENUM).map((v) => (
              <option key={v} value={v}>
                {t(`admin.ackMode.${v}`)}
              </option>
            ))}
          </Select>
        </Field>
        {ackMode === ConsentAckModeENUM.ORG && (
          <Field>
            <Label htmlFor="notice-minAckRole">{t('admin.fields.minAckRole')}</Label>
            <Select
              id="notice-minAckRole"
              value={minAckRole}
              disabled={locked}
              onChange={(e) => setMinAckRole(e.target.value as RoleENUM)}
            >
              <option value="" disabled>
                {t('admin.fields.minAckRole')}
              </option>
              {ORG_ROLE_ENUM_VALUES.map((role) => (
                <option key={role} value={role}>
                  {t('admin:orgRole.' + role)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field>
          <Label>{t('admin.fields.targetRoles')}</Label>
          <div className="flex flex-wrap gap-4">
            {ORG_ROLE_ENUM_VALUES.map((role) => (
              <span key={role} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  aria-label={t('admin:orgRole.' + role)}
                  checked={targetRoles.includes(role)}
                  onChange={(checked) => toggleTargetRole(role, checked)}
                />
                {t('admin:orgRole.' + role)}
              </span>
            ))}
          </div>
        </Field>
        <Field>
          <Label htmlFor="notice-frequency">{t('admin.fields.frequency')}</Label>
          <Select
            id="notice-frequency"
            value={frequency}
            disabled={locked}
            onChange={(e) => setFrequency(e.target.value as ConsentFrequencyENUM)}
          >
            {Object.values(ConsentFrequencyENUM).map((v) => (
              <option
                key={v}
                value={v}
                // Mirrors ck_consent_notice_every_time_feature: EVERY_TIME is
                // not allowed when gateType is APP_WIDE.
                disabled={v === ConsentFrequencyENUM.EVERY_TIME && gateType === ConsentGateTypeENUM.APP_WIDE}
              >
                {t(`admin.frequency.${v}`)}
              </option>
            ))}
          </Select>
        </Field>
        {frequency === ConsentFrequencyENUM.EVERY_TIME && (
          <Field>
            <Label htmlFor="notice-ttl">{t('admin.fields.everyTimeTtlHours')}</Label>
            <NumberInput
              id="notice-ttl"
              whole
              min={1}
              value={everyTimeTtlHours}
              onChange={(hours) => setEveryTimeTtlHours(hours ?? NaN)}
            />
          </Field>
        )}
        {formError && (
          <div role="alert">
            <Banner intent="danger">{formError}</Banner>
          </div>
        )}
      </div>
    </FormDialog>
  );
}
