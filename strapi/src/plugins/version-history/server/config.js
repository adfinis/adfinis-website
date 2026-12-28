'use strict';

module.exports = {
  default: {
    // uids of the content types that get a version on every publication
    contentTypes: [],
    // null keeps every version; a number keeps only the newest ones
    maxVersions: null,
  },
  validator(config) {
    const { contentTypes, maxVersions } = config;
    if (!Array.isArray(contentTypes) || contentTypes.some((uid) => typeof uid !== 'string')) {
      throw new Error('contentTypes must be a list of content type uids');
    }
    if (maxVersions !== null && !(Number.isInteger(maxVersions) && maxVersions > 0)) {
      throw new Error('maxVersions must be null or a whole number above 0');
    }
  },
};
