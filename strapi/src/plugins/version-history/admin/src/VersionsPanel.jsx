import * as React from 'react';
import { Button, Flex, Typography } from '@strapi/design-system';
import { useFetchClient } from '@strapi/strapi/admin';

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
        <Button variant="secondary" fullWidth disabled={!canRestore}>
          Restore
        </Button>
      </Flex>
    ),
  };
};

export { VersionsPanel };
