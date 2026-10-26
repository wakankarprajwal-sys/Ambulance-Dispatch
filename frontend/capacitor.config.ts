import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.resqgrid.driver',
  appName: 'ResQGrid Driver MDT',
  webDir: 'dist',
  server: {
    // On production device, load from bundled dist files
    // Remove or comment out androidScheme to use file:// (default offline)
    androidScheme: 'https',
  },
  plugins: {
    Geolocation: {
      // Prompts user for precise GPS permission on Android
    },
  },
};

export default config;
