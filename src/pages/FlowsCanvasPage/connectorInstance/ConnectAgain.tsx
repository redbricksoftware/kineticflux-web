import { ConnectWithDocusignButton } from '@/pages/ConnectorsPage/ConnectWithDocusignButton';
import { ConnectWithSlackButton } from '@/pages/ConnectorsPage/ConnectWithSlackButton';
import { ConnectWithZendeskButton } from '@/pages/ConnectorsPage/ConnectWithZendeskButton';
import { SignInWithGoogleButton } from '@/pages/ConnectorsPage/SignInWithGoogleButton';

const SIGN_IN = { docusign: ConnectWithDocusignButton, slack: ConnectWithSlackButton, google: SignInWithGoogleButton, zendesk: ConnectWithZendeskButton };

/** The sign-in of a vendor that has one here. Nothing for the others. */
export function ConnectAgain({ vendor, orgId, onConnected }: { vendor: string; orgId: string; onConnected: () => void }) {
  if (!Object.hasOwn(SIGN_IN, vendor)) return null;
  const SignIn = SIGN_IN[vendor as keyof typeof SIGN_IN];
  return (
    <div className="rounded-md border border-border p-4 empty:hidden">
      <SignIn orgId={orgId} onConnected={onConnected} />
    </div>
  );
}
