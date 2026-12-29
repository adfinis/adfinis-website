'use strict';

/**
 * Admin routes: only reachable for a logged in admin user, under
 * /version-history. The controller checks the rights on the content type.
 */
const route = (method, path, handler) => ({
  method,
  path,
  handler: `versions.${handler}`,
  config: { policies: ['admin::isAuthenticatedAdmin'] },
});

/** Only for users whose role may manage the settings of this plugin. */
const settingsRoute = (method, path, handler) => ({
  method,
  path,
  handler: `settings.${handler}`,
  config: {
    policies: [
      'admin::isAuthenticatedAdmin',
      { name: 'admin::hasPermissions', config: { actions: ['plugin::version-history.settings'] } },
    ],
  },
});

module.exports = {
  admin: {
    type: 'admin',
    routes: [
      route('GET', '/versions', 'find'),
      route('GET', '/versions/:id', 'findOne'),
      route('POST', '/versions/:id/restore', 'restore'),
      settingsRoute('GET', '/settings', 'find'),
      settingsRoute('PUT', '/settings', 'update'),
      settingsRoute('POST', '/backfill', 'backfill'),
    ],
  },
};
