import {checkVersions} from './release-version.mjs';
checkVersions(process.env.VERSION ?? '');
