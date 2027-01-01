// The `test` of every browser test file: node:test with a time limit, so that a browser that
// hangs fails the test by its name. (--test-timeout in package.json limits a whole file: it
// ends a process that a hung browser keeps alive.)
import { test as nodeTest } from 'node:test';

const LIMIT_MS = 90000; // the longest test takes about 11 s

export const test = (name, body) => nodeTest(name, { timeout: LIMIT_MS }, body);
