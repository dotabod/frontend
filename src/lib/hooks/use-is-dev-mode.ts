import { createContext, useContext } from 'react'

// The overlay reads local storage once when the source loads. The dev toggle
// reloads that source, so every HUD layer can share the same snapshot.
export const OverlayDevMode = createContext(false)

export const useIsDevMode = () => useContext(OverlayDevMode)
