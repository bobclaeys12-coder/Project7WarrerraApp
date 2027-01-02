import { expect, it } from 'vitest'
import { markOpened, openedState } from './opened'

const MIN = 60_000

it('marks the battles I opened, and which one was last', () => {
  const opened = markOpened(markOpened({}, 'a', 0), 'b', 2 * MIN)
  expect(openedState(opened, 'a', 3 * MIN)).toEqual({ ago: 3 * MIN, last: false })
  expect(openedState(opened, 'b', 3 * MIN)).toEqual({ ago: MIN, last: true })
  expect(openedState(opened, 'c', 3 * MIN)).toBeNull()
})
it('makes a battle last again when reopened', () => {
  const opened = markOpened(markOpened(markOpened({}, 'a', 0), 'b', MIN), 'a', 2 * MIN)
  expect(openedState(opened, 'a', 2 * MIN)?.last).toBe(true)
  expect(openedState(opened, 'b', 2 * MIN)?.last).toBe(false)
})
it('forgets after an hour', () => {
  const opened = markOpened({}, 'a', 0)
  expect(openedState(opened, 'a', 60 * MIN)).toBeNull()
  expect(markOpened(opened, 'b', 60 * MIN)).toEqual({ b: 60 * MIN })
})
it('never shows a negative time when the clock on screen is a little behind', () => {
  expect(openedState({ a: 1000 }, 'a', 0)).toEqual({ ago: 0, last: true })
})
