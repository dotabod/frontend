// Both page shells render this, so the palette is in the server HTML, leaves with the shell and
// never reaches the OBS overlay. It targets the body so portaled menus and dialogs get it too.
// Do not go back to body:has(...): Chrome then restyles the whole page as tooltips and switches change.
const css = `
:root body {
  --color-gray-950: #0b0c14;
  --color-gray-900: #141621;
  --color-gray-800: #1e2130;
  --color-gray-700: #34384c;
  --color-gray-600: #535970;
  --color-gray-500: #878ca5;
  --color-gray-400: #a3a8bf;
  --color-gray-300: #c1c5d8;
  --color-gray-200: #e3e5f1;
  --color-gray-100: #f5f5fc;
  --color-purple-200: #ddd2ff;
  --color-purple-300: #c2abff;
  --color-purple-400: #ac8aff;
  --color-purple-500: #9468ff;
  --color-purple-600: #8051ef;
  --color-purple-700: #7041dd;
  --color-purple-800: #6236c7;
  --color-purple-900: #49268e;
}

:root body :is(.ant-app, .ant-layout, .ant-menu, .ant-btn, .ant-tabs, .ant-input, .ant-select, .ant-segmented, .ant-popover, .ant-drawer) {
  font-family: var(--font-sans);
}

:root body .ant-popover-container {
  background: var(--color-gray-800);
  border: 1px solid var(--color-gray-700);
}

:root body .ant-input::placeholder {
  color: var(--color-gray-400);
}
`

export const SitePalette = () => <style>{css}</style>
