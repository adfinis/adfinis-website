import * as React from 'react';
import { Box, Flex, Typography } from '@strapi/design-system';

const KIND_LABELS = { added: 'Added', removed: 'Removed', changed: 'Changed' };
const MAX_LENGTH = 400;

const shorten = (text) => (text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text);

/**
 * One old or new value. The minus or plus sign tells them apart,
 * so the difference does not depend on colour alone.
 */
const Value = ({ sign, text, background, label }) => (
  <Box background={background} paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} hasRadius>
    <Typography
      variant="omega"
      style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
      aria-label={`${label}: ${shorten(text)}`}
    >
      <span aria-hidden>{sign} </span>
      {shorten(text)}
    </Typography>
  </Box>
);

/** What one version changed, compared with the version before it. */
const ChangeList = ({ changes, isInitial }) => {
  if (isInitial) {
    return (
      <Typography textColor="neutral600">
        Initial version. This is the first version that was stored for this page.
      </Typography>
    );
  }
  if (!changes.length) {
    return <Typography textColor="neutral600">No changes</Typography>;
  }

  return (
    <Flex tag="ul" direction="column" alignItems="stretch" gap={4}>
      {changes.map((change) => (
        <Flex tag="li" key={`${change.kind}-${change.path}`} direction="column" alignItems="stretch" gap={1}>
          <Flex gap={2} justifyContent="space-between" alignItems="flex-start">
            <Typography fontWeight="bold" style={{ wordBreak: 'break-word' }}>
              {change.label}
            </Typography>
            <Typography variant="pi" textColor="neutral600">
              {KIND_LABELS[change.kind]}
            </Typography>
          </Flex>
          {change.before !== null && (
            <Value sign="-" text={change.before} background="danger100" label="Before" />
          )}
          {change.after !== null && (
            <Value sign="+" text={change.after} background="success100" label="After" />
          )}
        </Flex>
      ))}
    </Flex>
  );
};

export { ChangeList };
