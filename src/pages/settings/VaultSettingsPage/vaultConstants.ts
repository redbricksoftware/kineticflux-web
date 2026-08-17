// web/src/pages/settings/VaultSettingsPage/vaultConstants.ts

// Minimum acceptable org vault token length, shared by every client-side gate
// that reasons about token strength:
//   - TokenInputWithStrengthMeter's `valid` computation (init/rotate wizards)
//   - AddRecoverySharesWizard's step-1 Continue gate
// The server performs a proper canary-verify; these client gates are UX-only.
export const MIN_ORG_TOKEN_LENGTH = 32;
