Source: https://www.npmjs.com/package/@material/material-color-utilities (README of npm package; main repo https://github.com/material-foundation/material-color-utilities)
Read from: `npm view @material/material-color-utilities readme` (registry.npmjs.org), version 0.4.0, plus the package's published `index.d.ts` and `dynamiccolor/*.d.ts`
Read on: 2026-12-12

# @material/material-color-utilities: seed colour to scheme

**Answer:** Build a `SchemeTonalSpot` (variant choice is ours; whether it is the Material You default is [verify]) from the seed's HCT value, once for light and once for dark, and read each role from `MaterialDynamicColors`. This is what example 01 does.

## What the README shows
- Package "powers the Material Design 3 (M3) color system, including choosing theme colors from images and creating tones of colors; all in a new color space" (HCT).
- `Hct.fromInt(argb)` exposes hue, chroma, tone.
- High-level: `themeFromSourceColor(argbFromHex('#f82506'), customColors)` returns a theme (schemes + palettes + custom colours); `applyTheme(theme, {target, dark})` writes CSS custom properties; the README checks `prefers-color-scheme` to choose `dark`. Note `applyTheme` is a runtime DOM helper; we pre-generate at build time instead (no runtime cost, CSP-friendly).

## From the published type definitions (read)
- Scheme classes: `SchemeTonalSpot`, `SchemeVibrant`, `SchemeExpressive`, `SchemeNeutral`, `SchemeMonochrome`, `SchemeContent`, `SchemeFidelity`, `SchemeFruitSalad`, `SchemeRainbow`.
- Constructor: `new SchemeTonalSpot(sourceColorHct, isDark, contrastLevel, specVersion?, platform?)`. `contrastLevel` is a number; 0 is standard. Higher values are for the "increased contrast" accessibility setting: the same function can emit a medium/high contrast variant. [verify range: -1 to 1 is the documented convention in the upstream repo; not read in this task]
- `MaterialDynamicColors` instance methods return a `DynamicColor` per role (`primary()`, `onPrimary()`, `surfaceContainerHigh()`, `outlineVariant()`...); `.getArgb(scheme)` gives the value. Static (e.g. `MaterialDynamicColors.primary`) forms exist but surface-container ones are marked deprecated in favour of the instance methods.

## Practical finding (observed by running it)
Version 0.4.0 is an ESM package ("type": "module") whose compiled files contain some extensionless relative imports (e.g. `./dynamic_scheme`). Plain `import` from Node 22 fails with `ERR_MODULE_NOT_FOUND`. Example 01 works around it with a 10-line resolve hook (`resolve-hook.mjs` + `register.mjs`, loaded with `node --import`). A bundler (Vite) resolves these fine, so this only matters for a plain-Node build script.

## For this project
Run the generator in a build/dev script only; commit the output CSS. Changing the seed colour regenerates both schemes and the contrast check (example 02) gates it.
