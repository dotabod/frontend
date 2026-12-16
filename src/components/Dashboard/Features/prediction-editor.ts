import { defaultSettings } from '@/lib/default-settings'

export interface PredictionSettings {
  title: string
  yes: string
  no: string
  duration: number | string
}

type Fields = Record<keyof PredictionSettings, string>

const fieldsFor = (settings: PredictionSettings): Fields => ({
  ...settings,
  duration: String(settings.duration),
})

const defaults = fieldsFor(defaultSettings.betsInfo)

const same = (a: Fields, b: Fields) =>
  a.title === b.title && a.yes === b.yes && a.no === b.no && a.duration === b.duration

interface Editor {
  saved: Fields
  draft: Fields
  pending: Fields | null
  queued: Fields | null
  conflict: boolean
  failed: boolean
}

export const initialEditor = (settings: PredictionSettings): Editor => {
  const saved = fieldsFor(settings)
  return { conflict: false, draft: saved, failed: false, pending: null, queued: null, saved }
}

export const predictionStatus = ({ draft, pending, queued, saved, conflict }: Editor) => {
  const errors: Partial<Fields> = {}
  const title = draft.title.trim()
  const yes = draft.yes.trim()
  const no = draft.no.trim()
  const seconds = Number(draft.duration)
  if (!title || title.length > 45) {
    errors.title = 'Enter a title of 1 to 45 characters.'
  }
  if (!yes || yes.length > 25) {
    errors.yes = 'Enter a Yes answer of 1 to 25 characters.'
  }
  if (!no || no.length > 25) {
    errors.no = 'Enter a No answer of 1 to 25 characters.'
  } else if (no.toLowerCase() === yes.toLowerCase()) {
    errors.no = 'Use different answers for Yes and No.'
  }
  if (!/^\d+$/u.test(draft.duration) || seconds < 30 || seconds > 1800) {
    errors.duration = 'Enter 30 to 1800 whole seconds.'
  }

  // The PATCH schema requires a numeric string, even when GET returned a number.
  const value = { duration: String(seconds), no, title, yes }
  const valid = Object.keys(errors).length === 0
  const latest = queued ?? pending ?? saved
  const edited = !same(draft, latest)
  const dirty = edited && (!valid || !same(value, latest))
  return {
    canDiscard: Boolean(queued) || edited,
    canSave: dirty && !conflict && !queued && valid,
    dirty,
    errors,
    isDefault: same(draft, defaults),
    value,
  }
}

type Action =
  | { type: 'edit'; field: keyof Fields; value: string }
  | { type: 'refresh'; settings: PredictionSettings }
  | { type: 'discard' }
  | { type: 'defaults' }
  | { type: 'keep' }
  | { type: 'save' }
  | { type: 'settled'; request: Fields; success: boolean }

const refresh = (state: Editor, settings: PredictionSettings): Editor => {
  const saved = fieldsFor(settings)
  // SWR publishes the optimistic value before the PATCH has succeeded.
  if (same(saved, state.saved) || (state.pending && same(saved, state.pending))) {
    return state
  }
  if (!state.pending && (same(state.draft, state.saved) || same(saved, state.draft))) {
    return initialEditor(saved)
  }
  return { ...state, conflict: true, queued: null, saved }
}

const settle = (state: Editor, request: Fields, success: boolean): Editor => {
  const saved = success && !state.conflict ? request : state.saved
  const pending = state.queued && !same(state.queued, saved) ? state.queued : null
  const hasDraft = !same(state.draft, saved)
  return {
    ...state,
    conflict: state.conflict && hasDraft,
    failed: !success && !pending && hasDraft,
    pending,
    queued: null,
    saved,
  }
}

export const predictionReducer = (state: Editor, action: Action): Editor => {
  switch (action.type) {
    case 'defaults':
    case 'edit': {
      const draft =
        action.type === 'defaults' ? defaults : { ...state.draft, [action.field]: action.value }
      return {
        ...state,
        conflict: state.conflict && (Boolean(state.pending) || !same(draft, state.saved)),
        draft,
        failed: false,
      }
    }
    case 'discard': {
      return {
        ...initialEditor(state.saved),
        draft: state.pending ?? state.saved,
        pending: state.pending,
      }
    }
    case 'keep': {
      return { ...state, conflict: false }
    }
    case 'refresh': {
      return refresh(state, action.settings)
    }
    case 'save': {
      const { canSave, value } = predictionStatus(state)
      if (!canSave) {
        return state
      }
      return state.pending
        ? { ...state, draft: value, queued: value }
        : { ...state, draft: value, failed: false, pending: value }
    }
    case 'settled': {
      if (action.request !== state.pending) {
        return state
      }
      return settle(state, action.request, action.success)
    }
    default: {
      return state
    }
  }
}
