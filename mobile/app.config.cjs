const base = require('./app.json').expo;
const profiles = require('./build-profiles.cjs');
module.exports = () => {
  const profile = profiles.select();
  if (process.env.LEARNDO_AUTH_BUILD !== '1') return base;
  return { ...base, name: profile.name, slug: profile.slug, scheme: profile.scheme,
    android: { ...base.android, package: profile.package, allowBackup: false,
      blockedPermissions: [...new Set([...(base.android?.blockedPermissions ?? []), 'android.permission.CAMERA', 'android.permission.RECORD_AUDIO'])] },
    plugins: [...base.plugins, 'expo-secure-store', 'expo-font', './plugins/with-student-https.cjs'],
    extra: { ...base.extra, studentAuthenticationBuild: true, learnDoBuildChannel: profile.channel,
      learnDoApiOrigin: `https://${profile.host}:${profile.port}` } };
};
