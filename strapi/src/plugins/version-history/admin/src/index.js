import { VersionsPanel } from './VersionsPanel';

const PLUGIN_ID = 'version-history';

export default {
  register(app) {
    app.registerPlugin({ id: PLUGIN_ID, name: PLUGIN_ID });

    // Settings > Global settings > Versioning settings.
    // A plugin can add a link to Global settings or to a section of its
    // own. Strapi does not let it add one to Administration panel.
    app.addSettingsLink('global', {
      id: `${PLUGIN_ID}-settings`,
      intlLabel: { id: `${PLUGIN_ID}.settings.link`, defaultMessage: 'Versioning settings' },
      to: PLUGIN_ID,
      Component: () =>
        import('./SettingsPage').then((module) => ({ default: module.ProtectedSettingsPage })),
      permissions: [{ action: 'plugin::version-history.settings', subject: null }],
    });
  },

  bootstrap(app) {
    // Added last, so the panel sits below Entry and Preview in the edit view.
    app
      .getPlugin('content-manager')
      .apis.addEditViewSidePanel((panels) => [...panels, VersionsPanel]);
  },
};
