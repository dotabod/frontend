import type CommandDetail from './command-detail'

export const matchesCommand = (
  command: Pick<
    (typeof CommandDetail)[keyof typeof CommandDetail],
    'alias' | 'title' | 'cmd' | 'description'
  >,
  search: string,
) => {
  const term = search.trim().toLowerCase()
  return [
    command.title,
    command.description,
    command.cmd,
    ...(command.alias ?? []).map((alias) => `!${alias}`),
  ].some((value) => value.toLowerCase().includes(term))
}
