import { isSignInVendor } from '@/api/connectors/useVendorOauth';
import { ConnectWithSlackButton } from '@/pages/ConnectorsPage/ConnectWithSlackButton';
import { ConnectWithVendorButton } from '@/pages/ConnectorsPage/ConnectWithVendorButton';
import { ConnectWithZendeskButton } from '@/pages/ConnectorsPage/ConnectWithZendeskButton';
import { SignInWithGoogleButton } from '@/pages/ConnectorsPage/SignInWithGoogleButton';

interface SignInProps {
  orgId: string;
  /** The form of the connection, for a vendor that needs an entry before the sign-in. */
  known?: Readonly<Record<string, string>>;
  onConnected: () => void;
}

const SIGN_IN = {
  slack: ConnectWithSlackButton,
  google: SignInWithGoogleButton,
  zendesk: ConnectWithZendeskButton,
};

function signInOf(vendor: string, { known, ...props }: SignInProps) {
  if (isSignInVendor(vendor)) return <ConnectWithVendorButton vendor={vendor} known={known} {...props} />;
  if (!Object.hasOwn(SIGN_IN, vendor)) return null;
  const SignIn = SIGN_IN[vendor as keyof typeof SIGN_IN];
  return <SignIn {...props} />;
}

/** The sign-in of a vendor that has one here. Nothing for the others. */
export function ConnectAgain({ vendor, ...props }: SignInProps & { vendor: string }) {
  const signIn = signInOf(vendor, props);
  if (!signIn) return null;
  return (
    <div className="rounded-md border border-border p-4 empty:hidden">
      {signIn}
    </div>
  );
}
