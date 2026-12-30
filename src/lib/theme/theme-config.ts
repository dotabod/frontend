import type { ConfigProviderProps, ThemeConfig } from 'antd'
import { theme } from 'antd'

const colors = {
  gray200: 'var(--color-gray-200)',
  gray300: 'var(--color-gray-300)',
  gray400: 'var(--color-gray-400)',
  gray600: 'var(--color-gray-600)',
  gray700: 'var(--color-gray-700)',
  gray800: 'var(--color-gray-800)',
  gray900: 'var(--color-gray-900)',
  purple200: 'var(--color-purple-200)',
  purple300: 'var(--color-purple-300)',
  purple400: 'var(--color-purple-400)',
  purple500: 'var(--color-purple-500)',
  purple600: 'var(--color-purple-600)',
  purple700: 'var(--color-purple-700)',
  purple800: 'var(--color-purple-800)',
  purple900: 'var(--color-purple-900)',
}

// Tags lost their border and trailing gap in antd 6. Keep both.
export const tagConfig: ConfigProviderProps['tag'] = {
  styles: { root: { marginInlineEnd: 8 } },
  variant: 'outlined',
}

// Create a stable theme configuration that won't change between renders
const themeConfig: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  components: {
    Button: {
      colorLink: colors.purple300,
      colorPrimary: colors.purple800,
      colorPrimaryActive: colors.purple900,
      colorPrimaryHover: colors.purple700,
      primaryColor: colors.gray200,
    },
    Checkbox: {
      colorPrimary: colors.purple500,
      colorPrimaryActive: colors.purple600,
      colorPrimaryHover: colors.purple500,
    },
    Menu: {
      itemColor: colors.gray300,
      itemHoverBg: colors.gray700,
      itemSelectedBg: colors.gray600,
      itemSelectedColor: colors.gray200,
      subMenuItemBg: colors.gray800,
      subMenuItemSelectedColor: colors.gray300,
    },
    Radio: {
      buttonCheckedBg: colors.gray700,
      buttonCheckedBgDisabled: colors.gray900,
      buttonCheckedColorDisabled: colors.gray400,
      buttonSolidCheckedActiveBg: colors.purple900,
      buttonSolidCheckedBg: colors.purple800,
      buttonSolidCheckedColor: colors.gray200,
      buttonSolidCheckedHoverBg: colors.purple700,
      colorPrimary: colors.purple300,
      colorPrimaryActive: colors.purple400,
      colorPrimaryHover: colors.purple200,
    },
    Segmented: {
      itemActiveBg: colors.gray700,
      itemColor: colors.gray300,
      itemHoverBg: colors.gray700,
      itemHoverColor: colors.gray200,
      itemSelectedBg: colors.gray600,
      itemSelectedColor: colors.gray200,
      trackBg: colors.gray900,
    },
    Slider: {
      dotBorderColor: 'rgb(107, 33, 168)',
      handleActiveColor: 'white',
      handleColor: 'white',
      railBg: 'rgba(255, 255, 255, 0.25)',
      railHoverBg: 'rgba(255, 255, 255, 0.35)',
      trackBg: 'rgb(107, 33, 168)',
      trackHoverBg: 'rgb(126, 34, 206)',
    },
    Spin: {
      colorPrimary: colors.purple300,
    },
    Steps: {
      colorPrimary: colors.purple500,
      colorPrimaryActive: colors.purple300,
      colorPrimaryHover: colors.purple300,
    },
    Switch: {
      colorPrimary: colors.purple500,
      colorPrimaryHover: colors.purple400,
    },
    Tabs: {
      colorPrimary: colors.purple400,
      itemActiveColor: colors.purple300,
      itemHoverColor: colors.purple300,
      itemSelectedColor: colors.purple300,
    },
  },
  // antd scopes its variables to this class. Left to itself it derives one from where the provider
  // sits, so the build-time stylesheet's variables would not apply until React runs.
  cssVar: { key: 'css-var-dotabod' },
  // Set hash to false to avoid hash-based class names which can cause issues in SSR
  hashed: false,
  token: {
    colorBgContainer: colors.gray800,
    colorBgContainerDisabled: colors.gray900,
    colorBgLayout: colors.gray900,
    colorLink: colors.purple500,
    colorLinkActive: colors.purple300,
    colorLinkHover: colors.purple300,
    colorPrimary: colors.purple300,
    colorPrimaryActive: colors.purple400,
    colorPrimaryHover: colors.purple200,
    colorText: colors.gray200,
    colorTextDisabled: colors.gray400,
    controlItemBgActive: colors.gray700,
    controlItemBgActiveDisabled: colors.gray800,
    controlItemBgActiveHover: colors.gray600,
  },
}

export default themeConfig
