---
name: "Bazaar & Pantry"
description: "Warm paprika-terracotta and cool deep-pine design system for a neighborhood kirana ordering and store operations platform."
---

## Overview

Bazaar & Pantry is built for neighborhood families and local store staff who value speed, clarity, and trust over visual noise. The aesthetic is grounded, simple, and utilitarian: warm ivory surfaces keep everyday pantry browsing calm, hot paprika-terracotta drives primary shopping actions, and a cool deep-pine secondary accent anchors stock status, delivery badges, and dark-tinted highlights without complex art or heavy decoration.

## Colors

The palette pairs a warm, appetizing **Paprika Terracotta** primary with a grounded **Cool Deep Pine** secondary on crisp **Warm Ivory** surfaces. Status colors are reserved strictly for stock availability, order progress, and error feedback.

```yaml
colors:
  deep-pine: "#1E463A"
  success: "#1E6B47"
  on-success: "#FFFFFF"
  warning: "#B85D00"
  on-warning: "#FFFFFF"
  light:
    primary: "#96220E"
    on-primary: "#FFFFFF"
    primary-container: "#B83A24"
    on-primary-container: "#FFDED8"
    secondary: "#3E6659"
    on-secondary: "#FFFFFF"
    secondary-container: "#BEE9D8"
    on-secondary-container: "#1E463A"
    tertiary: "#005478"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#006D9B"
    on-tertiary-container: "#CDE9FF"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FFF8F6"
    on-background: "#251816"
    surface: "#FFF8F6"
    surface-dim: "#EDD5D0"
    surface-bright: "#FFF8F6"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FFF0EE"
    surface-container: "#FFE9E5"
    surface-container-high: "#FCE3DE"
    surface-container-highest: "#F6DDD8"
    on-surface: "#251816"
    surface-variant: "#FEDBD4"
    on-surface-variant: "#59413C"
    outline: "#8D716B"
    outline-variant: "#E0BFB9"
    inverse-surface: "#3C2D2A"
    inverse-on-surface: "#FFEDE9"
    inverse-primary: "#FFB4A5"
  dark:
    primary: "#FFB4A5"
    on-primary: "#650A00"
    primary-container: "#B83A24"
    on-primary-container: "#FFDED8"
    secondary: "#A5D0BF"
    on-secondary: "#0D372C"
    secondary-container: "#264E42"
    on-secondary-container: "#94BEAE"
    tertiary: "#87CEFF"
    on-tertiary: "#00344D"
    tertiary-container: "#006D9B"
    on-tertiary-container: "#CDE9FF"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#1C100E"
    on-background: "#F6DDD8"
    surface: "#1C100E"
    surface-dim: "#1C100E"
    surface-bright: "#453633"
    surface-container-lowest: "#170B09"
    surface-container-low: "#251816"
    surface-container: "#2A1C1A"
    surface-container-high: "#352724"
    surface-container-highest: "#40312E"
    on-surface: "#F6DDD8"
    surface-variant: "#59413C"
    on-surface-variant: "#E0BFB9"
    outline: "#A88A84"
    outline-variant: "#59413C"
    inverse-surface: "#F6DDD8"
    inverse-on-surface: "#3C2D2A"
    inverse-primary: "#AD321D"
```

## Typography

**Instrument Sans** gives headings and product names crisp neo-grotesque clarity. **Alata** handles body copy and descriptions with friendly, open legibility on mobile screens. **Spline Sans Mono** is reserved for prices, pack weights, SKU codes, and tabular totals.

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Instrument Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Instrument Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Instrument Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Alata"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Alata"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile screens use a single-column **Fluid Grid** with `16px` page margins and `12px` card gutters on a strict `4px` base unit. Sticky bottom navigation and floating cart bars maintain clear offset padding on the main scroll container.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal surface steps and 1px hairline borders** (`outline-variant`) rather than drop shadows or glassmorphism. Cards sit on `surface-container-lowest` (`#FFFFFF`) over `surface` (`#FFF8F6`), separated by crisp `1px` borders. Sticky bottom bars use a subtle top border rather than heavy shadows.

## Shapes

Corners are approachable and practical: `12px` (`md`) for product cards and summary panels, `8px` (`DEFAULT`) for buttons, inputs, and pack-size pills, and `9999px` (`full`) for filter chips and status badges.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions are immediate and tactile. Button presses, filter chip toggles, and quantity steppers respond within `100ms` using `ease-out`. Drawers and bottom sheets enter over `220ms` with deceleration and exit in `150ms`. Nothing loops or bounces.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is **warm, direct, and practical**. Headings and buttons use sentence case. Action buttons name the outcome (`Add to cart`, `Place order`, `Apply coupon`). Currency uses `₹` with tabular numerals (`₹385`), pack weights use standard Indian kirana units (`500g`, `1kg`, `500ml`), and empty or out-of-stock states offer a clear next step (`Notify when back` or `Choose pickup`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
