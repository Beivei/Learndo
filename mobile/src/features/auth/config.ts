import Constants from 'expo-constants';
export const studentBuild = Constants.expoConfig?.extra?.studentAuthenticationBuild === true;
const extra = Constants.expoConfig?.extra;
const channel = extra?.learnDoBuildChannel ?? 'production';
if (channel !== 'production' && channel !== 'orange') throw new Error('Unknown LearnDO build channel.');
if (channel === 'orange' && !studentBuild) throw new Error('Orange requires the authentication build.');
const expected = channel === 'orange' ? 'https://learndo-study-test.local:7444' : 'https://learndo-study.local:7443';
if (extra?.learnDoApiOrigin !== undefined && extra.learnDoApiOrigin !== expected)
  throw new Error('LearnDO build identity and HTTPS origin differ.');
if (channel === 'orange' && extra?.learnDoApiOrigin !== expected)
  throw new Error('Orange HTTPS origin must be explicit.');
// Every authenticated feature imports this same validated public origin; storage is unchanged.
export const authBaseUrl = expected;
