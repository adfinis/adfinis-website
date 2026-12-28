import * as React from 'react';
import { Button, Flex, Typography } from '@strapi/design-system';
import { useFetchClient, useNotification } from '@strapi/strapi/admin';
import { RestoreModal } from './RestoreModal';

/**
 * After a restore the page is reloaded, so the edit view shows the restored
 * draft. The message for the editor is kept here until the page is back.
 */
const NOTICE_KEY = 'version-history.restored';

const noticeFor = (version, { dropped }) => {
  const restored = `Version ${version.versionNumber} restored as draft.`;
  if (!dropped.length) return restored;
  const labels = dropped.map((link) => link.label).join(', ');
  return `${restored} Some links no longer exist and were left out: ${labels}`;
};

/** Shows the message of a restore that happened just before a reload. */
const useRestoredNotice = () => {
  const { toggleNotification } = useNotification();

  React.useEffect(() => {
    const message = window.sessionStorage.getItem(NOTICE_KEY);
    if (!message) return;
    window.sessionStorage.removeItem(NOTICE_KEY);
    toggleNotification({ type: 'success', message, timeout: 8000 });
  }, [toggleNotification]);
};

/** Opens the draft tab of the current page, with fresh data. */
const reloadAsDraft = () => {
  const url = new URL(window.location.href);
  url.searchParams.set('status', 'draft');
  window.location.assign(url);
};

/**
 * Loads the versions of the page that is open in the edit view.
 * Returns null until they are loaded, and when the user may not see them.
 */
const useVersions = ({ model, documentId, locale, refreshOn }) => {
  const { get } = useFetchClient();
  const [versions, setVersions] = React.useState(null);

  React.useEffect(() => {
    if (!documentId) {
      setVersions(null);
      return undefined;
    }

    let isCurrent = true;
    get('/version-history/versions', { params: { contentType: model, documentId, locale } })
      .then(({ data }) => isCurrent && setVersions(data))
      .catch(() => isCurrent && setVersions(null));

    return () => {
      isCurrent = false;
    };
    // refreshOn changes when the page is saved or published
  }, [get, model, documentId, locale, refreshOn]);

  return versions;
};

/**
 * The "Versions" block in the side panel of the edit view.
 *
 * It shows the number of the version that is live now, and a button to
 * restore an older one. Strapi calls this function like a component and
 * renders the title and content it returns. Returning null hides the block.
 */
const VersionsPanel = ({ model, documentId, document, collectionType }) => {
  const [isRestoring, setIsRestoring] = React.useState(false);
  useRestoredNotice();
  const versions = useVersions({
    model,
    documentId: collectionType === 'collection-types' ? documentId : undefined,
    locale: document?.locale,
    refreshOn: `${document?.updatedAt}-${document?.status}`,
  });

  if (!versions?.meta.tracked) return null;
  const { currentVersionNumber, canRestore } = versions.meta;

  return {
    title: 'Versions',
    content: (
      <Flex direction="column" alignItems="stretch" gap={3} width="100%">
        {currentVersionNumber ? (
          <Typography fontWeight="bold">Version {currentVersionNumber}</Typography>
        ) : (
          <Typography textColor="neutral600">No published version yet</Typography>
        )}
        <Button
          variant="secondary"
          fullWidth
          disabled={!canRestore}
          onClick={() => setIsRestoring(true)}
        >
          Restore
        </Button>
        {isRestoring && (
          <RestoreModal
            versions={versions.data}
            draftModified={document?.status === 'modified'}
            onClose={() => setIsRestoring(false)}
            onRestored={(version, result) => {
              window.sessionStorage.setItem(NOTICE_KEY, noticeFor(version, result));
              reloadAsDraft();
            }}
          />
        )}
      </Flex>
    ),
  };
};

export { VersionsPanel };
