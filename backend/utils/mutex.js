/**
 * Tiny keyed mutex. Supply-chain updates for the same produce batch must be
 * processed one at a time so that quantities, event sequence numbers and
 * blockchain nonces cannot race.
 */
const tails = new Map();

function withLock(key, task) {
  const previous = tails.get(key) || Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.then(
    () => undefined,
    () => undefined
  );
  tails.set(key, tail);
  tail.finally(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}

module.exports = { withLock };
