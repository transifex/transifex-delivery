/* globals describe, it */

const { expect } = require('chai');

const { validatePushSourceContentMeta } = require('../../src/helpers/validators');

describe('validatePushSourceContentMeta', () => {
  it('should accept a boolean force_source_update', () => {
    expect(() => validatePushSourceContentMeta({ force_source_update: true }))
      .to.not.throw();
    expect(() => validatePushSourceContentMeta({ force_source_update: false }))
      .to.not.throw();
  });

  it('should reject a non-boolean force_source_update', () => {
    expect(() => validatePushSourceContentMeta({ force_source_update: 'yes' }))
      .to.throw('Invalid Payload');
  });
});
