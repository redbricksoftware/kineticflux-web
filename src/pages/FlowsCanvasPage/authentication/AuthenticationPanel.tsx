import { useState } from 'react';
import { Plus, Split, Trash2 } from 'lucide-react';
import { SecretPicker } from '@/components/SecretPicker/SecretPicker';
import type { FlowConnectorAuthProfile } from './authProfiles';
import { getConnectorLabel } from './authProfiles';

interface ConnectorAuthSection {
  vendor: string;
  profiles: ReadonlyArray<FlowConnectorAuthProfile>;
  authFields: ReadonlyArray<{ fieldKey: string; label: string }>;
  nodes: ReadonlyArray<{ nodeId: string; label: string; assignedProfileId: string }>;
  nodeCounts: ReadonlyMap<string, number>;
}

interface Props {
  organizationId: string;
  readOnly: boolean;
  sections: ReadonlyArray<ConnectorAuthSection>;
  onSplitProfile: (vendor: string) => void;
  onRenameProfile: (profileId: string, name: string) => void;
  onRemoveSplitProfile: (profileId: string) => void;
  onProfileFieldChange: (profileId: string, fieldKey: string, secretRefId: string) => void;
  onAssignNodeProfile: (vendor: string, nodeId: string, profileId: string) => void;
}

export function AuthenticationPanel({
  organizationId,
  readOnly,
  sections,
  onSplitProfile,
  onRenameProfile,
  onRemoveSplitProfile,
  onProfileFieldChange,
  onAssignNodeProfile,
}: Props) {
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});

  if (sections.length === 0) return null;

  return (
    <aside className="w-80 shrink-0 border-r border-border bg-card-bg flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border">
        <h2 className="text-sm font-semibold text-fg">Authentication</h2>
        <p className="text-xs text-muted-fg">Manage shared connector auth profiles</p>
      </div>
      <div className="overflow-y-auto p-3 space-y-3">
        {sections.map((section) => (
          <section key={section.vendor} className="rounded-md border border-border bg-background">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <p className="text-sm font-medium">{getConnectorLabel(section.vendor)}</p>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs disabled:opacity-50"
                onClick={() => onSplitProfile(section.vendor)}
                disabled={readOnly}
              >
                <Split size={12} />
                Split
              </button>
            </div>

            <div className="space-y-2 p-2">
              {section.profiles.map((profile, index) => {
                const canRemove = index > 0;
                const draftName = draftNames[profile.profileId] ?? profile.name;
                return (
                  <div key={profile.profileId} className="rounded border border-border p-2">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <input
                          type="text"
                          aria-label={`Authentication profile ${profile.name}`}
                          className="w-full rounded border border-input bg-background px-2 py-1 text-xs"
                          value={draftName}
                          onChange={(e) =>
                            setDraftNames((prev) => ({ ...prev, [profile.profileId]: e.target.value }))
                          }
                          onBlur={() => {
                            onRenameProfile(profile.profileId, draftName);
                            setDraftNames((prev) => {
                              const trimmed = draftName.trim();
                              if (!trimmed) {
                                const { [profile.profileId]: _removed, ...rest } = prev;
                                return rest;
                              }
                              return { ...prev, [profile.profileId]: trimmed };
                            });
                          }}
                          disabled={readOnly}
                        />
                        <p className="mt-1 text-[11px] text-muted-fg">
                          {section.nodeCounts.get(profile.profileId) ?? 0} node(s)
                        </p>
                      </div>
                      {canRemove && (
                        <button
                          type="button"
                          className="rounded border border-border p-1 text-muted-fg hover:text-fg disabled:opacity-50"
                          onClick={() => onRemoveSplitProfile(profile.profileId)}
                          disabled={readOnly}
                          aria-label={`Remove ${profile.name}`}
                          title="Remove split profile"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {section.authFields.map((authField) => (
                        <div key={`${profile.profileId}-${authField.fieldKey}`} className="space-y-1">
                          <label className="text-[11px] text-muted-fg">
                            {authField.label}
                          </label>
                          <SecretPicker
                            organizationId={organizationId}
                            value={profile.fields?.[authField.fieldKey] ?? ''}
                            disabled={readOnly}
                            onChange={(secretRefId) =>
                              onProfileFieldChange(profile.profileId, authField.fieldKey, secretRefId)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {section.profiles.length === 0 && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs"
                  onClick={() => onSplitProfile(section.vendor)}
                  disabled={readOnly}
                >
                  <Plus size={12} />
                  Add profile
                </button>
              )}
            </div>
            {section.nodes.length > 0 && (
              <div className="border-t border-border p-2 space-y-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-fg">Node assignment</p>
                {section.nodes.map((nodeRow) => (
                  <div key={nodeRow.nodeId} className="flex items-center gap-2">
                    <span className="flex-1 text-xs text-fg truncate">{nodeRow.label}</span>
                    <select
                      className="rounded border border-input bg-background px-2 py-1 text-xs"
                      value={nodeRow.assignedProfileId}
                      disabled={readOnly}
                      onChange={(e) => onAssignNodeProfile(section.vendor, nodeRow.nodeId, e.target.value)}
                    >
                      {section.profiles.map((profile) => (
                        <option key={profile.profileId} value={profile.profileId}>
                          {profile.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </aside>
  );
}
