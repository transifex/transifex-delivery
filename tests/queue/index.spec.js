/* globals describe, it, before, beforeEach, after, afterEach */

const { expect } = require('chai');
const Queue = require('bull');
const config = require('../../src/config');
const { createClient } = require('../../src/helpers/ioredis');
const queue = require('../../src/queue');

const HOUR_MS = 60 * 60 * 1000;
const jobId = 'test_token:de_CH:content';
const payload = { type: 'test:noop' };

describe('Queue addJob', () => {
  let bull;
  let client;
  let jobKey;
  let lockKey;

  before(async () => {
    // A second handle on the same queue, to inspect and tamper with jobs
    bull = new Queue(config.get('queue:name'), {
      createClient: () => createClient(),
    });
    await bull.isReady();
    client = bull.client;
    jobKey = bull.toKey(jobId);
    lockKey = `${jobKey}:lock`;
  });

  beforeEach(async () => {
    // Other specs start a worker in this process. Pause the queue so that
    // it does not consume the jobs under test.
    await bull.pause();
    await client.del(jobKey, lockKey);
  });

  afterEach(async () => {
    await client.del(lockKey);
    const job = await bull.getJob(jobId);
    if (job) await job.remove();
    await bull.resume();
  });

  after(async () => {
    await bull.close();
  });

  async function isQueued() {
    const jobs = await bull.getWaiting();
    return jobs.some((job) => job && job.id === jobId);
  }

  it('should add a new job', async () => {
    await queue.addJob(jobId, payload);

    expect(await isQueued()).to.equal(true);
    expect((await bull.getJob(jobId)).data).to.deep.equal(payload);
  });

  it('should reuse a recent job', async () => {
    await queue.addJob(jobId, payload);
    await queue.addJob(jobId, { type: 'test:other' });

    expect((await bull.getJob(jobId)).data).to.deep.equal(payload);
  });

  it('should replace a job that is too old', async () => {
    await queue.addJob(jobId, payload);
    await client.hset(jobKey, 'timestamp', Date.now() - 3 * HOUR_MS);

    await queue.addJob(jobId, { type: 'test:other' });

    expect(await isQueued()).to.equal(true);
    expect((await bull.getJob(jobId)).data).to.deep.equal({ type: 'test:other' });
  });

  it('should replace a job orphaned by a late worker', async () => {
    await queue.addJob(jobId, payload);
    const lateJob = await bull.getJob(jobId);
    // another worker completes the job, which deletes it...
    await (await bull.getJob(jobId)).remove();
    // ...and then the late worker, having lost its lock, fails to finish it
    let error;
    try {
      await lateJob.moveToFailed(new Error('Missing lock'));
    } catch (e) {
      error = e;
    }
    expect(error).to.be.an('error');
    expect(await client.exists(jobKey)).to.equal(1);
    expect(await client.hexists(jobKey, 'timestamp')).to.equal(0);
    expect(await isQueued()).to.equal(false);

    await queue.addJob(jobId, payload);

    expect(await isQueued()).to.equal(true);
    expect((await bull.getJob(jobId)).data).to.deep.equal(payload);
  });

  it('should not remove a job without timestamp while it is locked', async () => {
    await client.hset(jobKey, 'processedOn', Date.now());
    await client.set(lockKey, 'worker-token', 'PX', 30000);

    await queue.addJob(jobId, payload);

    expect(await client.hgetall(jobKey)).to.have.all.keys('processedOn');
    expect(await isQueued()).to.equal(false);
  });
});
