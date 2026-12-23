import { client } from './client';
import type {
  CreateProServiceQuoteDTO,
} from '@kineticflux/shared-dto/pro-service-quote/dto/create-pro-service-quote.dto';
import type {
  PreviewProServiceQuoteDTO,
} from '@kineticflux/shared-dto/pro-service-quote/dto/preview-pro-service-quote.dto';
import type {
  ProServiceQuoteRead,
} from '@kineticflux/shared-dto/pro-service-quote/dto/pro-service-quote-read.dto';
import type {
  UpdateOrgProServiceConfigDTO,
} from '@kineticflux/shared-dto/pro-service-quote/dto/update-org-pro-service-config.dto';
import type {
  UpdateProServiceQuoteDTO,
} from '@kineticflux/shared-dto/pro-service-quote/dto/update-pro-service-quote.dto';
import type {
  UpdateProServiceQuoteSettingsDTO,
  ProServiceQuoteSettingsRead,
} from '@kineticflux/shared-dto/pro-service-quote/dto/update-settings.dto';
import type {
  UpsertComponentIntegrationMinutesDTO,
  ComponentIntegrationMinutesRead,
} from '@kineticflux/shared-dto/pro-service-quote/dto/upsert-component-integration-minutes.dto';
import type { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';

interface ListResponse {
  items: ProServiceQuoteRead[];
  nextCursor: string | null;
}

interface ComponentMinutesListResponse {
  items: ComponentIntegrationMinutesRead[];
  nextCursor: string | null;
}

interface TestWebhookResponse {
  status: 'ok' | 'error';
  statusCode?: number;
  detail?: string;
}

/** `null` clears a value, and one that is left out stays as it is. */
export type ProServiceQuoteSettingsChange = Pick<UpdateProServiceQuoteSettingsDTO, 'webhookSecret'> & {
  [K in 'defaultRateLowPerHour' | 'defaultRateHighPerHour' | 'webhookUrl']?: string | null;
};

/** svc waits up to 30 s for the model that drafts the text, and every draft costs (web-007-03). */
const PREVIEW_TIMEOUT_MS = 45_000;

export const proServiceQuotesApi = {
  preview: (orgId: string, flowId: string) =>
    client
      .post<PreviewProServiceQuoteDTO>(
        `/organizations/${orgId}/flows/${flowId}/pro-service-quotes/preview`,
        undefined,
        { timeout: PREVIEW_TIMEOUT_MS },
      )
      .then((r) => r.data),

  submit: (orgId: string, flowId: string, body: CreateProServiceQuoteDTO) =>
    client
      .post<ProServiceQuoteRead>(
        `/organizations/${orgId}/flows/${flowId}/pro-service-quotes`,
        body,
      )
      .then((r) => r.data),

  list: (
    orgId: string,
    params: { status?: QuoteStatusENUM; cursor?: string; limit?: number } = {},
  ) =>
    client
      .get<ListResponse>(`/organizations/${orgId}/pro-service-quotes`, { params })
      .then((r) => r.data),

  get: (orgId: string, id: string) =>
    client
      .get<ProServiceQuoteRead>(`/organizations/${orgId}/pro-service-quotes/${id}`)
      .then((r) => r.data),

  patch: (orgId: string, id: string, body: UpdateProServiceQuoteDTO) =>
    client
      .patch<ProServiceQuoteRead>(`/organizations/${orgId}/pro-service-quotes/${id}`, body)
      .then((r) => r.data),
};

export const proServiceQuotesAdminApi = {
  list: (
    params: {
      status?: QuoteStatusENUM;
      orgId?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ) =>
    client
      .get<ListResponse>(`/admin/pro-service-quotes`, { params })
      .then((r) => r.data),

  get: (id: string) =>
    client
      .get<ProServiceQuoteRead>(`/admin/pro-service-quotes/${id}`)
      .then((r) => r.data),

  patch: (id: string, body: UpdateProServiceQuoteDTO) =>
    client
      .patch<ProServiceQuoteRead>(`/admin/pro-service-quotes/${id}`, body)
      .then((r) => r.data),

  getSettings: () =>
    client
      .get<ProServiceQuoteSettingsRead>(`/admin/pro-service-quotes/settings`)
      .then((r) => r.data),

  putSettings: (body: ProServiceQuoteSettingsChange) =>
    client
      .put<ProServiceQuoteSettingsRead>(`/admin/pro-service-quotes/settings`, body)
      .then((r) => r.data),

  testWebhook: () =>
    client
      .post<TestWebhookResponse>(`/admin/pro-service-quotes/settings/test-webhook`)
      .then((r) => r.data),

  listMinutes: () =>
    client
      .get<ComponentMinutesListResponse>(`/admin/pro-service-quotes/component-minutes`)
      .then((r) => r.data),

  upsertMinutes: (
    componentName: string,
    body: UpsertComponentIntegrationMinutesDTO,
  ) =>
    client
      .put<ComponentIntegrationMinutesRead>(
        `/admin/pro-service-quotes/component-minutes/${encodeURIComponent(componentName)}`,
        body,
      )
      .then((r) => r.data),

  upsertOrgRate: (orgId: string, body: UpdateOrgProServiceConfigDTO) =>
    client
      .put(`/admin/pro-service-quotes/org-rate-overrides/${orgId}`, body)
      .then((r) => r.data),
};
