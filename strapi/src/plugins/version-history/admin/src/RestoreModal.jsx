import * as React from 'react';
import { Badge, Box, Button, Flex, Loader, Modal, Typography } from '@strapi/design-system';
import { ClockCounterClockwise } from '@strapi/icons';
import { useFetchClient } from '@strapi/strapi/admin';
import { styled } from 'styled-components';
import { ChangeList } from './ChangeList';

const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  );

const errorMessageOf = (error) =>
  error?.response?.data?.error?.message ?? error?.message ?? 'Something went wrong';

/**
 * Loads one version with its changes when it is selected.
 * Versions never change, so each one is fetched only once.
 */
const useVersionDetail = (id) => {
  const { get } = useFetchClient();
  const cache = React.useRef(new Map());
  const [state, setState] = React.useState({ id: null, detail: null, error: null });

  React.useEffect(() => {
    if (id === null) return undefined;
    if (cache.current.has(id)) {
      setState({ id, detail: cache.current.get(id), error: null });
      return undefined;
    }

    let isCurrent = true;
    setState({ id, detail: null, error: null });
    get(`/version-history/versions/${id}`)
      .then(({ data }) => {
        cache.current.set(id, data.data);
        if (isCurrent) setState({ id, detail: data.data, error: null });
      })
      .catch((error) => isCurrent && setState({ id, detail: null, error: errorMessageOf(error) }));

    return () => {
      isCurrent = false;
    };
  }, [get, id]);

  // Never show the changes of the version that was selected before.
  return state.id === id ? state : { id, detail: null, error: null };
};

/*
 * The layout follows the dialog Strapi itself uses to copy an existing
 * component ("Use existing content..."): a list on the left, a preview on
 * the right, each with its own scroll, and the actions in the footer.
 */
const ModalContent = styled(Modal.Content)`
  width: 92rem;
  max-width: calc(100% - ${({ theme }) => theme.spaces[8]});
  height: 60rem;
`;

const ModalFooter = styled(Modal.Footer)`
  flex: 0 0 auto;
`;

const Panes = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;

  ${({ theme }) => theme.breakpoints.medium} {
    flex-direction: row;
  }
`;

const VersionsPane = styled(Flex)`
  flex: 0 0 auto;
  max-height: 40%;
  min-height: 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral150};

  ${({ theme }) => theme.breakpoints.medium} {
    width: 30rem;
    max-height: none;
    border-bottom: 0;
    border-right: 1px solid ${({ theme }) => theme.colors.neutral150};
  }
`;

const ChangesPane = styled(Flex)`
  flex: 1;
  min-width: 0;
  min-height: 0;
`;

const Scrollable = styled(Flex)`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`;

const ChangesHeader = styled(Flex)`
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral150};
`;

const VersionButton = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spaces[1]};
  width: 100%;
  border: 1px solid transparent;
  border-radius: ${({ theme }) => theme.borderRadius};
  background: transparent;
  color: ${({ theme }) => theme.colors.neutral800};
  padding: ${({ theme }) => theme.spaces[2]} ${({ theme }) => theme.spaces[3]};
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.neutral100};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary600};
    outline-offset: -2px;
  }

  &[aria-pressed='true'] {
    border-color: ${({ theme }) => theme.colors.primary200};
    background: ${({ theme }) => theme.colors.primary100};
  }
`;

/** A version in the list on the left: a button that stays pressed while selected. */
const VersionOption = ({ version, isSelected, onSelect }) => (
  <VersionButton type="button" aria-pressed={isSelected} onClick={onSelect}>
    <Flex gap={2} alignItems="center" wrap="wrap">
      <Typography fontWeight="bold" textColor="inherit">
        Version {version.versionNumber}
      </Typography>
      {version.isCurrent && (
        <Badge size="S" active>
          Current
        </Badge>
      )}
    </Flex>
    <Typography variant="pi" textColor="neutral600">
      {formatDate(version.createdAt)} · {version.authorName ?? 'System'}
    </Typography>
  </VersionButton>
);

/** The right side before a version is picked. */
const NothingSelected = () => (
  <Flex direction="column" alignItems="center" justifyContent="center" gap={2} padding={6} grow={1}>
    <Flex color="neutral400">
      <ClockCounterClockwise width="2.4rem" height="2.4rem" />
    </Flex>
    <Typography variant="omega" textColor="neutral600" textAlign="center">
      Pick a version to see what it changed.
    </Typography>
  </Flex>
);

/** The right side for the picked version: its name, then what it changed. */
const VersionChanges = ({ version, detail, error }) => (
  <>
    <ChangesHeader
      alignItems="center"
      gap={4}
      paddingTop={4}
      paddingBottom={4}
      paddingLeft={5}
      paddingRight={5}
    >
      <Typography fontWeight="bold" textColor="neutral800" ellipsis tag="h3">
        Version {version.versionNumber} · {detail?.isInitial ? 'Content' : 'Changes'}
      </Typography>
    </ChangesHeader>
    <Scrollable direction="column" alignItems="stretch" padding={5}>
      {error && <Typography textColor="danger600">{error}</Typography>}
      {!error && !detail && (
        <Flex justifyContent="center" padding={6}>
          <Loader small>Loading the changes</Loader>
        </Flex>
      )}
      {detail && (
        <ChangeList
          changes={detail.changes}
          isInitial={detail.isInitial}
          content={detail.content}
        />
      )}
    </Scrollable>
  </>
);

/** The line in the footer: an error or a warning, else what a restore does. */
const FooterNote = ({ restoreError, hasUnsavedEdits, draftModified }) => {
  if (restoreError) {
    return (
      <Typography variant="pi" textColor="danger600" role="alert">
        {restoreError}
      </Typography>
    );
  }
  if (hasUnsavedEdits) {
    return (
      <Typography variant="pi" textColor="danger600">
        This page has unsaved changes. Save or discard them before you restore a version.
      </Typography>
    );
  }
  if (draftModified) {
    return (
      <Typography variant="pi" textColor="warning600">
        The draft has unpublished changes. Restoring overwrites them.
      </Typography>
    );
  }
  return (
    <Typography variant="pi" textColor="neutral600">
      The version is copied into the draft: the published page won&apos;t change until you
      publish.
    </Typography>
  );
};

/**
 * The dialog to pick a version and restore it.
 *
 * Left: the versions. Right: what the picked version changed. Picking a
 * version only shows it. Nothing is restored until the editor presses
 * "Restore to this version", which works for every version but the current.
 *
 * A restore reloads the page. Edits that are typed but not saved would be
 * lost, or worse: saved over the restored draft. So they block the restore.
 */
const RestoreModal = ({ versions, draftModified, hasUnsavedEdits, onClose, onRestored }) => {
  const { post } = useFetchClient();
  const [selectedId, setSelectedId] = React.useState(null);
  const [isRestoring, setIsRestoring] = React.useState(false);
  const [restoreError, setRestoreError] = React.useState(null);
  const { detail, error } = useVersionDetail(selectedId);
  const selected = versions.find((version) => version.id === selectedId) ?? null;

  const restore = async () => {
    setIsRestoring(true);
    setRestoreError(null);
    try {
      const { data } = await post(`/version-history/versions/${selectedId}/restore`);
      onRestored(selected, data.data);
    } catch (failure) {
      setRestoreError(errorMessageOf(failure));
      setIsRestoring(false);
    }
  };

  return (
    <Modal.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <ModalContent>
        <Modal.Header>
          <Modal.Title>Restore a version</Modal.Title>
        </Modal.Header>
        <Panes>
          <VersionsPane direction="column" alignItems="stretch">
            <Box paddingTop={4} paddingLeft={4} paddingRight={4} paddingBottom={1}>
              <Typography variant="sigma" textColor="neutral600" id="version-history-list">
                Published versions
              </Typography>
            </Box>
            <Scrollable
              role="group"
              aria-labelledby="version-history-list"
              direction="column"
              alignItems="stretch"
              gap={1}
              padding={2}
            >
              {versions.map((version) => (
                <VersionOption
                  key={version.id}
                  version={version}
                  isSelected={version.id === selectedId}
                  onSelect={() => setSelectedId(version.id)}
                />
              ))}
            </Scrollable>
          </VersionsPane>
          <ChangesPane direction="column" alignItems="stretch">
            {selected ? (
              <VersionChanges version={selected} detail={detail} error={error} />
            ) : (
              <NothingSelected />
            )}
          </ChangesPane>
        </Panes>
        <ModalFooter gap={4}>
          <FooterNote
            restoreError={restoreError}
            hasUnsavedEdits={hasUnsavedEdits}
            draftModified={draftModified}
          />
          <Flex gap={2} shrink={0}>
            <Modal.Close>
              <Button variant="tertiary">Cancel</Button>
            </Modal.Close>
            <Button
              onClick={restore}
              disabled={!selected || selected.isCurrent || hasUnsavedEdits}
              loading={isRestoring}
            >
              Restore to this version
            </Button>
          </Flex>
        </ModalFooter>
      </ModalContent>
    </Modal.Root>
  );
};

export { RestoreModal };
