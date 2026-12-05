---
title: Getting started
---

# What is Lupine.js?

Lupine.js is a framework for apps in TypeScript and TSX: no virtual DOM, no compiler of its own, hardly any dependencies.

| Package | For |
| --- | --- |
| `lupine.core` | what all of them share: signals and plain helpers. `lupine.web` and `lupine.native.core` pass all of it on, so an app imports from those |
| `lupine.web` | web front ends: TSX, router, CSS-in-JS, themes, SSR |
| `lupine.web.components` | components for web pages (desktop and mobile); those for five platforms are in `lupine.native.components` |
| `lupine.api` | Node.js back ends: several apps, router, databases, SSR, admin console |
| `lupine.press` | documentation sites from Markdown (this one, for example) |
| `lupine.native.*` | native apps for iOS, Android, macOS, Windows; the same code also builds as a web page |

## A first component

```tsx
import { createSignal, CssProps } from 'lupine.web';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  const css: CssProps = {
    padding: '20px',
    textAlign: 'center',
    button: { padding: '4px 16px', '&:hover': { color: 'red' } },
  };
  return (
    <div css={css}>
      <p>count: {count}</p>
      <button onClick={() => setCount(count() + 1)}>+1</button>
    </div>
  );
};
```

The component function runs once; a click updates that one text. Mind that it is `{count}`, not `{count()}`: see [Signals](../essentials/signals).

## Start

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev
```

Open [http://localhost:11080](http://localhost:11080). For native apps see [Native: getting started](../native/started).

## What to read next

- [Signals](../essentials/signals): state, derived values, effects
- [Components and rendering](../essentials/rendering): conditions, lists, async content, ref
- [Forms](../essentials/forms) and [lists](../essentials/list)
- [SSR](../essentials/ssr), [router](../essentials/page-route), [CSS-in-JS](../essentials/css-in-js), [themes](../essentials/theme)
- [Back end](../essentials/api)
- [Components](../lupine.web.components/index) and [native apps](../native/overview)

## Working with AI

`.agents/skills/lupine-framework` in a project is a skill with the rules of this framework: signals, CSS-in-JS, SSR, native apps, the back end. Assistants that read skills use it by themselves; otherwise let the AI read it first:

> Read `.agents/skills/lupine-framework/SKILL.md` first. Create a "User Profile" component with a standard settings list (avatar, name, email) and a save button.
