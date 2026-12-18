import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.mysignet',
  appName: 'MySignet',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // The Android window behind both system bars is always navy.
    SystemBars: { style: 'DARK' },
    LocalNotifications: {
      smallIcon: 'ic_stat_signet',
      iconColor: '#0E2A47',
    },
  },
};

export default config;
