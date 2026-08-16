const { withAndroidManifest } = require('expo/config-plugins');

// Expo's prebuild config injects a legacy default Android permission set
// (RECORD_AUDIO, SYSTEM_ALERT_WINDOW, ...) that this app never uses and has
// no per-permission config flag to disable (unlike CAMERA, which
// app.json's expo-image-picker plugin already strips via
// { "cameraPermission": false }). Strip them the same way CAMERA is
// stripped: mark the manifest entry tools:node="remove" so Android's
// manifest merger drops it even though the react-native runtime itself
// still declares it.
const PERMISSIONS_TO_REMOVE = [
  'android.permission.RECORD_AUDIO',
  'android.permission.SYSTEM_ALERT_WINDOW',
];

function withStrippedAndroidPermissions(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];

    for (const permission of PERMISSIONS_TO_REMOVE) {
      const existing = manifest['uses-permission'].find(
        (item) => item.$['android:name'] === permission
      );
      if (existing) {
        existing.$['tools:node'] = 'remove';
      } else {
        manifest['uses-permission'].push({
          $: {
            'android:name': permission,
            'tools:node': 'remove',
          },
        });
      }
    }

    return config;
  });
}

module.exports = withStrippedAndroidPermissions;
