import { App, ConfigProvider } from 'antd'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import themeConfig from '../theme-config'

const variableClass = (html: string) => /class="ant-app (?<key>[\w-]+)/u.exec(html)?.groups?.key

describe('theme variables', () => {
  it('uses the same class wherever the provider sits, as the build-time stylesheet must', () => {
    const app = (
      <ConfigProvider theme={themeConfig}>
        <App>Page</App>
      </ConfigProvider>
    )

    // The stylesheet is generated from a much smaller tree than the one the server renders.
    const stylesheet = variableClass(renderToString(app))
    const page = variableClass(
      renderToString(
        <main>
          <header />
          <section>{app}</section>
        </main>,
      ),
    )

    expect(stylesheet).toBe('css-var-dotabod')
    expect(page).toBe(stylesheet)
  })
})
