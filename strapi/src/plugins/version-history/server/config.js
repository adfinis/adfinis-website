'use strict';

module.exports = {
  default: {
    // null keeps every version; a number keeps only the newest ones
    maxVersions: null,
  },
  validator(config) {
    // Which content types are versioned is not config: it is chosen in the
    // admin, under Settings > Versioning settings.
    const { maxVersions } = config;
    if (maxVersions !== null && !(Number.isInteger(maxVersions) && maxVersions > 0)) {
      throw new Error('maxVersions must be null or a whole number above 0');
    }
  },
};
