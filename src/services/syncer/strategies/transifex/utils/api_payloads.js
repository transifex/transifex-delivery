const _ = require('lodash');

const PATCH_ATTRIBUTES = [
  'character_limit',
  'tags',
  'developer_comment',
  'occurrences',
  'keep_translations',
];

function getPushStringPayload(resourceId, attributes) {
  return {
    attributes,
    relationships: {
      resource: {
        data: {
          id: resourceId,
          type: 'resources',
        },
      },
    },
    type: 'resource_strings',
  };
}

function getPatchStringPayload(stringId, attributes, mustPatchStrings) {
  return {
    attributes: _.pick(
      attributes,
      mustPatchStrings
        ? [...PATCH_ATTRIBUTES, 'strings']
        : PATCH_ATTRIBUTES,
    ),
    id: stringId,
    type: 'resource_strings',
  };
}

function getDeleteStringPayload(stringId) {
  return {
    id: stringId,
    type: 'resource_strings',
  };
}

// If the string extracted from the codebase is unknown to Transifex (ie is
// neither the latest upstream version nor any of the previous revisions), we
// must update the string on Transifex.
// When ignoreRevisions is true (e.g. force_source_update), we bypass the
// revision guard and update whenever the content differs from the current
// version, regardless of whether it matches a previous revision.
function stringContentChanged(attributes, existingString, revisions, ignoreRevisions = false) {
  const contentDiffers = !_.isEqual(attributes.strings, existingString.attributes.strings);
  if (ignoreRevisions) return contentDiffers;
  return (
    contentDiffers
    && !_.some(
      revisions,
      (revision) => _.isEqual(attributes.strings, revision),
    )
  );
}
// Return the names of the metadata attributes (eg tags, occurrences) whose
// pushed value differs from the one on Transifex. An empty list means the
// metadata is unchanged.
function stringMetadataChanges(attributes, existingAttributes) {
  const existing = existingAttributes || {};
  const normalize = (attr, value) => (
    attr === 'tags' && _.isEmpty(value) ? undefined : value
  );
  return _.filter(
    PATCH_ATTRIBUTES,
    (attr) => attr !== 'keep_translations'
      && !_.isUndefined(attributes[attr])
      && !_.isEqual(
        normalize(attr, attributes[attr]),
        normalize(attr, existing[attr]),
      ),
  );
}

module.exports = {
  getPushStringPayload,
  getPatchStringPayload,
  getDeleteStringPayload,
  stringMetadataChanges,
  stringContentChanged,
};
