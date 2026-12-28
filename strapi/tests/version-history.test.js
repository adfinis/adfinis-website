'use strict';

const { setupStrapi, cleanupStrapi } = require('./strapi');

const VERSION = 'plugin::version-history.version';

beforeAll(async () => {
  await setupStrapi();
});

afterAll(async () => {
  await cleanupStrapi();
});

describe('plugin', () => {
  it('is loaded with its content type and config', () => {
    expect(strapi.plugin('version-history')).toBeDefined();
    expect(strapi.getModel(VERSION).collectionName).toBe('version_history_versions');

    const config = strapi.config.get('plugin::version-history');
    expect(config.contentTypes).toHaveLength(7);
    expect(config.contentTypes).toContain('api::blog-page.blog-page');
    expect(config.maxVersions).toBeNull();
  });
});
