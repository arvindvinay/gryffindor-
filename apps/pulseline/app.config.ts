import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json with build-time settings that depend on your own Google
 * Cloud project. Set EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (e.g. in .env or as an
 * EAS environment variable) to enable Google Health sign-in on iPhone; the
 * Google Sign-In plugin then registers the reversed client ID as a URL scheme
 * so Google can hand the sign-in back to the app.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const plugins = [...(config.plugins ?? [])];
  if (iosClientId) {
    const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}`;
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme }]);
  }
  return { ...config, name: config.name ?? 'Pulseline', slug: config.slug ?? 'pulseline', plugins };
};
