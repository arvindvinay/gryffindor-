import { GOOGLE_HEALTH_LABEL } from './google-health';
import type { GoogleHealthSource } from './google-source';

/** The web preview runs on demo data; Google sign-in is only wired up in the phone apps. */
export const googleHealthSource: GoogleHealthSource = {
  label: GOOGLE_HEALTH_LABEL,
  isConfigured: () => false,
  connect: async () => false,
  disconnect: async () => {},
  account: async () => undefined,
  read: async () => {
    throw new Error('Google Health is available in the iPhone and Android apps.');
  },
};
