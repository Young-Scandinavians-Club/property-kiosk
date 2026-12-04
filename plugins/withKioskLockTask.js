const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

/**
 * Marks MainActivity as allowed to run in Lock Task Mode once the app is Device Owner
 * and allowlisted (see modules/kiosk-lock). The device-admin receiver itself lives in
 * the module's own manifest, which Gradle merges in.
 *
 * `if_whitelisted` is inert on devices where the app is not Device Owner.
 */
module.exports = function withKioskLockTask(config) {
  return withAndroidManifest(config, (cfg) => {
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    mainActivity.$['android:lockTaskMode'] = 'if_whitelisted';
    return cfg;
  });
};
