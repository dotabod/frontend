import { useState } from 'react'
import { useDebouncedCallback } from 'use-debounce'

// Keep an in-progress edit responsive, then hand display back to the optimistic
// settings cache. Revalidation and failed saves can change the value there.
export const useDebouncedSetting = <T extends string | number>(
  saved: T,
  updateSetting: (value: T) => void,
) => {
  const [draft, setDraft] = useState<T>()
  const save = useDebouncedCallback(
    (value: T) => {
      updateSetting(value)
      setDraft(undefined)
    },
    500,
    { flushOnExit: true },
  )

  const edit = (value: T) => {
    setDraft(value)
    save(value)
  }

  return [draft ?? saved, edit] as const
}
