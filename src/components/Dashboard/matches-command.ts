import type CommandDetail from './command-detail'

type Command = Pick<
  (typeof CommandDetail)[keyof typeof CommandDetail],
  'alias' | 'title' | 'cmd' | 'description'
>

// Command definitions are static. Index them once instead of allocating a new
// list of strings and normalizing every title and alias on each keystroke.
const searchFields = new WeakMap<Command, string[]>()

export const matchesCommand = (command: Command, search: string) => {
  const term = search.trim().toLowerCase()
  if (!term) {
    return true
  }

  let fields = searchFields.get(command)
  if (!fields) {
    fields = [
      command.title,
      command.description,
      command.cmd,
      ...(command.alias ?? []).map((alias) => `!${alias}`),
    ].map((value) => value.toLowerCase())
    searchFields.set(command, fields)
  }
  return fields.some((value) => value.includes(term))
}
