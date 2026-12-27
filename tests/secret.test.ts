import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open, seal } from '../server/ai/secret.ts'

test('Khóa AI: bản mã bị sửa, bị tráo hoặc có mã xác thực cắt ngắn đều không mở được', () => {
  const before = process.env.AI_SECRET
  process.env.AI_SECRET = 'x'.repeat(40)
  try {
    const s = seal('gia-tri-thu', 'a'), [v, iv, tag, body] = s.split('.')
    assert.equal(open(s, 'a'), 'gia-tri-thu')
    assert.equal(open(s, 'b'), null)
    // Mã xác thực ngắn dễ dò hơn nhiều, nên phải đúng 16 byte.
    const short = Buffer.from(tag!, 'base64url').subarray(0, 4).toString('base64url')
    assert.equal(open([v, iv, short, body].join('.'), 'a'), null)
  } finally { if (before === undefined) delete process.env.AI_SECRET; else process.env.AI_SECRET = before }
})
