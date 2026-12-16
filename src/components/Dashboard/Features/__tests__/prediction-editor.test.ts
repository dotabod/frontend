import { describe, expect, it } from 'vitest'

import { initialEditor, predictionReducer, predictionStatus } from '../prediction-editor'

const original = { duration: 90, no: 'Lose', title: 'Original', yes: 'Win' }
const start = initialEditor(original)

const editTitle = (value: string) => ({ field: 'title', type: 'edit', value }) as const
const results = [true, false].flatMap((first) => [true, false].map((second) => ({ first, second })))

const overlapCases = ['Original', 'First', 'Second'].flatMap((next) =>
  ['discard', 'Original', 'First', 'Second', 'Third'].map((last) => ({ last, next })),
)

describe('Prediction editor invariants', () => {
  it.each(results)(
    'protects later edits with first=$first and second=$second',
    ({ first, second }) => {
      // The reference is a log of accepted titles. Only an explicit, distinct save
      // can add an entry. Discard removes the waiting entry but cannot cancel a PATCH.
      for (const { next, last } of overlapCases) {
        const initial = predictionReducer(start, editTitle('First'))
        const active = predictionReducer(initial, { type: 'save' })
        const request = active.pending
        if (!request) {
          throw new Error('The first save must start')
        }
        const editing = predictionReducer(active, editTitle(next))
        const queued = predictionReducer(editing, { type: 'save' })
        const typed = predictionReducer(
          queued,
          last === 'discard' ? { type: 'discard' } : editTitle(last),
        )
        const settled = predictionReducer(typed, { request, success: first, type: 'settled' })
        const late = predictionReducer(settled, { request, success: !first, type: 'settled' })
        const final = late.pending
          ? predictionReducer(late, { request: late.pending, success: second, type: 'settled' })
          : late
        const confirmed = first ? 'First' : 'Original'
        const sendNext = last !== 'discard' && next !== 'First' && next !== confirmed
        const expected = sendNext && second ? next : confirmed
        const draft = last === 'discard' ? 'First' : last
        expect({
          canSave: predictionStatus(final).canSave,
          discard: predictionReducer(final, { type: 'discard' }).draft.title,
          draft: final.draft.title,
          ignoresLateResponse: late === settled,
          last,
          next,
          sentNext: settled.pending?.title ?? null,
        }).toStrictEqual({
          canSave: draft !== expected,
          discard: expected,
          draft,
          ignoresLateResponse: true,
          last,
          next,
          sentNext: sendNext ? next : null,
        })
      }
    },
  )

  it('starts and discards cleanly for legacy spacing and numeric strings', () => {
    const loaded = initialEditor({ ...original, duration: '090', title: ' Original ' })
    const edited = predictionReducer(loaded, editTitle('Other'))
    const discarded = predictionReducer(edited, { type: 'discard' })
    expect(predictionStatus(loaded).dirty).toBeFalsy()
    expect(predictionStatus(discarded).canSave).toBeFalsy()
    expect(discarded.draft).toStrictEqual(loaded.draft)
  })

  it('ignores an old failure even on a retry of the identical payload', () => {
    const edited = predictionReducer(start, editTitle('Edited'))
    const active = predictionReducer(edited, { type: 'save' })
    if (!active.pending) {
      throw new Error('The first save must start')
    }
    const failure = { request: active.pending, success: false, type: 'settled' } as const
    const retry = predictionReducer(predictionReducer(active, failure), { type: 'save' })
    expect(retry.pending).toStrictEqual(active.pending)
    expect(predictionReducer(retry, failure)).toBe(retry)
  })

  it('stops queued saves on conflicting refresh and preserves the latest draft', () => {
    let state = predictionReducer(start, editTitle('First'))
    state = predictionReducer(state, { type: 'save' })
    const request = state.pending
    if (!request) {
      throw new Error('The first save must start')
    }
    state = predictionReducer(state, editTitle('Next'))
    state = predictionReducer(state, { type: 'save' })
    state = predictionReducer(state, {
      settings: { ...original, title: 'Remote' },
      type: 'refresh',
    })
    state = predictionReducer(state, { request, success: true, type: 'settled' })
    expect(state.draft.title).toBe('Next')
    expect(state.pending).toBeNull()
    expect(predictionStatus(state).canSave).toBeFalsy()
    expect(predictionReducer(state, { type: 'discard' }).draft.title).toBe('Remote')
  })

  it('follows fresh settings when clean and requires review for divergent edits', () => {
    for (const draft of ['Original', 'Draft']) {
      for (const incoming of ['Original', 'Draft', 'Other']) {
        const current = predictionReducer(start, editTitle(draft))
        const settings = { ...original, title: incoming }
        const refreshed = predictionReducer(current, { settings, type: 'refresh' })
        const expected = draft === 'Original' ? incoming : draft
        expect(refreshed.draft.title).toBe(expected)
        expect(refreshed.conflict).toBe(draft === 'Draft' && incoming === 'Other')
        expect(predictionReducer(refreshed, { type: 'discard' }).draft.title).toBe(incoming)
      }
    }
  })

  it('checks numeric and string durations, answer collisions and text limits before any write', () => {
    const durations = ['', '29', '030', '90', '90.5', '1e2', '1800', '1801']
    const labels = [' ', ' WIN ', 'Win', 'Lose', 'x'.repeat(25), 'x'.repeat(26)]
    for (const duration of durations) {
      for (const no of labels) {
        for (const title of [' ', 'A'.repeat(45), 'A'.repeat(46)]) {
          const draft = { ...start.draft, duration, no, title }
          const result = predictionReducer({ ...start, draft }, { type: 'save' })
          const valid =
            ['030', '90', '1800'].includes(duration) &&
            ['Lose', 'x'.repeat(25)].includes(no) &&
            title.length === 45
          expect({ draft, sent: result.pending?.duration ?? null }).toStrictEqual({
            draft,
            sent: valid ? String(Number(duration)) : null,
          })
        }
      }
    }
  })
})
