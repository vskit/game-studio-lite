import assert from "node:assert/strict";
import test from "node:test";
import { Pool } from "../runtime/index.ts";

test("pool rejects foreign and duplicate releases, drains active and cached objects once", () => {
  const destroyed: object[] = [];
  const pool = new Pool({
    capacity: 1, create: () => ({ n: 0 }),
    reset: item => { item.n = 0; }, destroy: item => destroyed.push(item),
  });
  const first = pool.acquire();
  const second = pool.acquire();
  first.n = 9;
  assert.ok(pool.release(first));
  assert.ok(!pool.release(first) && !pool.release({ n: 0 }));
  pool.release(second);
  assert.equal(pool.idle, 1);
  assert.equal(pool.acquire(), first);
  assert.equal(first.n, 0);
  const third = pool.acquire();
  pool.release(first);
  assert.equal(pool.active, 1);
  pool.dispose();
  pool.dispose();
  assert.deepEqual(destroyed, [second, third, first]);
  assert.equal(new Set(destroyed).size, 3);
  assert.throws(() => pool.acquire(), /disposed/);
});
