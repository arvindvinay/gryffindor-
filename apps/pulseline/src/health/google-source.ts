import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';

import { GOOGLE_HEALTH_LABEL, GOOGLE_HEALTH_SCOPES, createGoogleHealthClient } from './google-health';
import type { HealthSnapshot } from './types';

/**
 * OAuth client IDs come from the build environment (see README → Google
 * Health). They identify the app to Google; they are not secrets.
 * - iOS: an "iOS" OAuth client for this bundle ID.
 * - Android: an "Android" OAuth client matched by package name + signing
 *   certificate. Nothing to pass at runtime, but the client must exist.
 */
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

let configured = false;
function configure() {
  if (configured) return;
  GoogleSignin.configure({
    scopes: [...GOOGLE_HEALTH_SCOPES],
    iosClientId: IOS_CLIENT_ID,
    webClientId: WEB_CLIENT_ID,
  });
  configured = true;
}

export interface GoogleHealthSource {
  label: string;
  /** False when the build has no Google OAuth client configured. */
  isConfigured(): boolean;
  /** Signs in (if needed) and asks for the health scopes. Resolves false if cancelled or refused. */
  connect(): Promise<boolean>;
  disconnect(): Promise<void>;
  /** Resolves the signed-in account's email, if any. */
  account(): Promise<string | undefined>;
  read(start: number, end: number): Promise<{ snapshot: HealthSnapshot; skipped: string[] }>;
}

const hasAllScopes = (granted: readonly string[]) => GOOGLE_HEALTH_SCOPES.every((s) => granted.includes(s));

export const googleHealthSource: GoogleHealthSource = {
  label: GOOGLE_HEALTH_LABEL,
  // iOS needs its client ID at runtime; Android finds its client by package name and signing key.
  isConfigured: () => Platform.OS === 'android' || Boolean(IOS_CLIENT_ID),

  async connect() {
    configure();
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return false;
    if (hasAllScopes(response.data.scopes)) return true;
    // Already signed in from before without the health scopes: ask for them now.
    const added = await GoogleSignin.addScopes({ scopes: [...GOOGLE_HEALTH_SCOPES] });
    return Boolean(added && isSuccessResponse(added) && hasAllScopes(added.data.scopes));
  },

  async disconnect() {
    configure();
    // Revoke so Google forgets the grant, not just this device's session.
    await GoogleSignin.revokeAccess().catch(() => null);
    await GoogleSignin.signOut().catch(() => null);
  },

  async account() {
    configure();
    if (!GoogleSignin.hasPreviousSignIn()) return undefined;
    const silent = await GoogleSignin.signInSilently().catch(() => undefined);
    return silent?.type === 'success' ? silent.data.user.email : undefined;
  },

  read(start, end) {
    configure();
    let lastToken: string | undefined;
    const client = createGoogleHealthClient({
      async getAccessToken(refresh) {
        if (refresh && lastToken) await GoogleSignin.clearCachedAccessToken(lastToken);
        // getTokens refreshes an expired token on its own; sign in silently first after a restart.
        if (!GoogleSignin.getCurrentUser()) await GoogleSignin.signInSilently();
        lastToken = (await GoogleSignin.getTokens()).accessToken;
        return lastToken;
      },
    });
    return client.read(start, end);
  },
};
