const path = require('path');
const Queue = require('bull');
const { createClient } = require('../helpers/ioredis');
const logger = require('../logger');
const config = require('../config');
const worker = require('./worker');

// Always create a new Redis client
const queue = new Queue(config.get('queue:name'), {
  createClient: () => createClient(),
});
let isInitialized = false;

/**
 * Initialize the queue system.
 */
async function initialize(subProcess) {
  if (isInitialized) return;
  isInitialized = true;
  // spawn workers
  const numWorkers = parseInt(config.get('queue:workers'), 10);
  if (numWorkers > 0 && subProcess) {
    logger.info(`Spawning ${numWorkers} workers`);
    queue.process(numWorkers, path.join(__dirname, 'worker.js'));
  } else {
    logger.info('Using internal workers');
    queue.process(worker);
  }
}

const MAX_JOB_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Add a job to the queue system.
 *
 * Behavior:
 * - If no job with this jobId exists, create a new job.
 * - If a job with this jobId exists:
 *    - If older than MAX_JOB_AGE_MS,
 *      treat it as "zombie/stalled-like", remove it, and create a new job.
 *    - If it has no timestamp, treat it as orphaned, remove it, and create a
 *      new job. Bull always stores a timestamp when adding a job, but a worker
 *      that lost its lock may write failure details after another worker has
 *      completed and deleted the job. That leaves a job that is in no list, so
 *      it never runs, yet blocks any new job with the same jobId.
 *    - Otherwise, reuse the existing job (no new job is created).
 * - Bull refuses to remove a job locked by an active worker, so running jobs
 *   are never removed.
 *
 * @param {String} jobId
 * @param {Object} payload
 * @returns {Promise<Job>} Bull Job instance
 */
async function addJob(jobId, payload) {
  const existing = await queue.getJob(jobId);

  if (existing) {
    const state = await existing.getState();
    const createdAt = existing.timestamp || 0;
    const now = Date.now();
    const ageMs = createdAt ? (now - createdAt) : null;

    const shouldRemove = ageMs === null || ageMs > MAX_JOB_AGE_MS;
    if (shouldRemove) {
      logger.info(
        `[queue] Existing job considered zombie (${ageMs === null ? 'no timestamp' : 'too old'}): ${jobId},
        state: ${state}, createdAt: ${createdAt}, ageMs: ${ageMs},
        maxAgeMs: ${MAX_JOB_AGE_MS}`,
      );
      try {
        await existing.remove();
      } catch (error) {
        logger.error(
          '[queue] Failed to remove existing job',
          {
            jobId,
            message: error.message,
          },
        );
      }
    }
  }

  const job = await queue.add(payload, {
    jobId,
    removeOnComplete: true,
    removeOnFail: true,
  });
  return job;
}

/**
 * Check if job exists.
 *
 * @param {String} jobId
 */
async function hasJob(jobId) {
  const job = await queue.getJob(jobId);
  return !!job;
}

/**
 * Return the number of jobs in the queue.
 *
 * @returns {Object}
 */
async function countJobs() {
  const counts = await queue.getJobCounts();
  return counts;
}

module.exports = {
  initialize,
  addJob,
  hasJob,
  countJobs,
};
