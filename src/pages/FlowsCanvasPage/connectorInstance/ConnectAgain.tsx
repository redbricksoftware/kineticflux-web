import { ConnectWithSlackButton } from '@/pages/ConnectorsPage/ConnectWithSlackButton';
import { ConnectWithVendorButton } from '@/pages/ConnectorsPage/ConnectWithVendorButton';
import { ConnectWithZendeskButton } from '@/pages/ConnectorsPage/ConnectWithZendeskButton';
import { SignInWithGoogleButton } from '@/pages/ConnectorsPage/SignInWithGoogleButton';

interface SignInProps {
  orgId: string;
  onConnected: () => void;
}

const SIGN_IN = {
  docusign: (props: SignInProps) => <ConnectWithVendorButton vendor="docusign" {...props} />,
  outreach: (props: SignInProps) => <ConnectWithVendorButton vendor="outreach" {...props} />,
  slack: ConnectWithSlackButton,
  google: SignInWithGoogleButton,
  zendesk: ConnectWithZendeskButton,
};

/** The sign-in of a vendor that has one here. Nothing for the others. */
export function ConnectAgain({ vendor, orgId, onConnected }: SignInProps & { vendor: string }) {
  if (!Object.hasOwn(SIGN_IN, vendor)) return null;
  const SignIn = SIGN_IN[vendor as keyof typeof SIGN_IN];
  return (
    <div className="rounded-md border border-border p-4 empty:hidden">
      <SignIn orgId={orgId} onConnected={onConnected} />
    </div>
  );
}
