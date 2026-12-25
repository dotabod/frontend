import './set-production-env.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

import { createCache, extractStyle, StyleProvider } from '@ant-design/cssinjs'
import {
  App,
  Button,
  ConfigProvider,
  Empty,
  Input,
  Popover,
  Segmented,
  Skeleton,
  Space,
  Tag,
  Tooltip,
} from 'antd'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'

import themeConfig from '../src/lib/theme/theme-config.ts'

// Precompute only the controls shared by the public site and command search.
// Ant's cache map lets the client skip these rules and still generate any
// other components on demand. No request or user data enters this stylesheet.
const cache = createCache()
const controls = createElement(
  App,
  null,
  createElement(Button),
  createElement(Empty),
  createElement(Input),
  createElement(Popover),
  createElement(Segmented, { options: ['All'] }),
  createElement(Skeleton),
  createElement(Space),
  createElement(Tag),
  createElement(Tooltip),
)
renderToString(
  createElement(
    StyleProvider,
    { cache, hashPriority: 'high' },
    createElement(ConfigProvider, { theme: themeConfig }, controls),
  ),
)

const directory = new URL('../src/generated/', import.meta.url)
await mkdir(directory, { recursive: true })
await writeFile(new URL('antd.css', directory), extractStyle(cache, true))
