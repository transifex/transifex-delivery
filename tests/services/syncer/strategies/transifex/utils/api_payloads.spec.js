/* globals describe, it */

const { expect } = require('chai');
const {
  stringMetadataChanges,
} = require('../../../../../../src/services/syncer/strategies/transifex/utils/api_payloads');

describe('stringMetadataChanges', () => {
  const existing = {
    character_limit: 100,
    developer_comment: 'comment',
    occurrences: 'a.js:1',
    tags: ['foo'],
  };

  it('should return no changes when metadata is equal', () => {
    expect(stringMetadataChanges({ ...existing }, existing)).to.eql([]);
  });

  it('should list each changed attribute', () => {
    expect(stringMetadataChanges({
      ...existing,
      occurrences: 'a.js:1,a.js:2',
      tags: ['foo', 'bar'],
    }, existing)).to.eql(['tags', 'occurrences']);
  });

  it('should ignore attributes that are not pushed and keep_translations', () => {
    expect(stringMetadataChanges(
      { occurrences: 'a.js:1', keep_translations: false },
      existing,
    )).to.eql([]);
  });

  it('should treat empty and missing tags as equal', () => {
    expect(stringMetadataChanges({ tags: [] }, { tags: undefined })).to.eql([]);
    expect(stringMetadataChanges({ tags: [] }, {})).to.eql([]);
  });

  it('should report pushed attributes when nothing exists yet', () => {
    expect(stringMetadataChanges({ tags: ['foo'] }, undefined)).to.eql(['tags']);
  });
});
