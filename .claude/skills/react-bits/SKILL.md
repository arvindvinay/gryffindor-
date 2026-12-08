---
name: react-bits
description: Add animated React components, backgrounds, text effects and UI sounds from React Bits (reactbits.dev) to a React web project — pick the right one from the 223-component catalogue, install it with the shadcn or jsrepo CLI in the right flavour (TS/JS, Tailwind/CSS), and wire it in. Use when someone asks for React Bits, a specific React Bits component (SplitText, Aurora, Silk, Dock, Ballpit…), or an animated hero, background, text reveal, cursor effect, card, carousel or interface sound for a React site. Not for React Native / Expo native screens.
---

# React Bits

[React Bits](https://reactbits.dev) is a free library of **223 animated React
components** in five categories, plus **201 synthesised UI sounds**. Every
component comes in four flavours: TypeScript or JavaScript, styled with
Tailwind or plain CSS. Components are copied into your project as source
(shadcn-style), not imported from an npm package, so you own and can edit them.

Catalogues (generated from the React Bits registry):
- [references/components.md](references/components.md): every component, what it does, and the npm packages it adds.
- [references/sounds.md](references/sounds.md): every sound and what it's for.

Search them with grep instead of reading them whole, e.g.
`grep -i "text" references/components.md`.

## Check it fits first

React Bits renders to the DOM (HTML, CSS, canvas, WebGL). It works in any
**React web** app: Vite, Next.js, Remix, Astro islands, CRA.

It does **not** work in:
- **React Native / Expo native screens**, e.g. `apps/pulseline` on iOS and
  Android. There is no DOM, CSS file or WebGL canvas there. For native motion,
  use Reanimated (see the `emil:animate-expo` skill). A component may run in
  an Expo app's *web* build only.
- **Plain HTML/JS pages without React**, e.g. the other apps in this repo.
  They would need React added first. Say so rather than forcing it in.

Vue, Svelte and Solid have official ports: vue-bits.dev, sveltebits.xyz and
solid-bits.dev.

## Pick the flavour

Install names are `<Component>-<LANG>-<STYLE>`:

| Project has | Suffix |
|---|---|
| `tsconfig.json` + Tailwind | `-TS-TW` |
| `tsconfig.json`, no Tailwind | `-TS-CSS` |
| JavaScript + Tailwind | `-JS-TW` |
| JavaScript, no Tailwind | `-JS-CSS` |

Check for `tsconfig.json`, and for `tailwindcss` in `package.json`, before
choosing. Use the exact install name from the catalogue, since capitalisation
matters: `ASCIIText`, not `AsciiText`.

## Install

**With shadcn** (preferred when the project already has `components.json`).
Add the registry once to `components.json`:

```json
{
  "registries": {
    "@react-bits": "https://reactbits.dev/r/{name}.json"
  }
}
```

then:

```bash
npx shadcn@latest add @react-bits/SplitText-TS-TW
```

**With jsrepo** (works without `components.json`):

```bash
npx jsrepo@latest add https://reactbits.dev/r/SplitText-TS-TW
```

Both copy the component files into the project's components folder and
install the npm packages it needs (the "Needs" column: `gsap`, `motion`,
`ogl`, `three`, `@hugeicons/react`, …). Use the project's own package manager.
If `bun.lock`, `pnpm-lock.yaml` or `yarn.lock` exists, use `bunx`, `pnpm dlx`
or `yarn dlx` instead of `npx`.

If the network blocks `reactbits.dev`, a component can be copied by hand from
the Code tab on its page (`https://reactbits.dev/c/<category>`). Ask the person
rather than writing it from memory: these components are long and specific.

**Agents over MCP:** React Bits works with the shadcn MCP server
(`npx shadcn@latest mcp init --client claude`), which lets a client browse and
add components directly once the registry above is in `components.json`.

## Use it

1. Open the installed file and read its props. Each component exports a
   default React component with a typed props interface (TS) and sensible
   defaults; don't guess prop names.
2. Import it from where the CLI put it, e.g.
   `import SplitText from '@/components/SplitText'`, and render it with only
   the props you need to change.
3. Backgrounds fill their parent, so give the parent a size and position:
   ```tsx
   <section className="relative h-[100svh] overflow-hidden">
     <Aurora colorStops={['#3A29FF', '#FF94B4', '#FF3232']} />
     <div className="relative z-10">…content…</div>
   </section>
   ```
4. Next.js App Router: components that use hooks, canvas or WebGL must render
   on the client. Add `'use client'` to the component file (or a wrapper) if
   the CLI didn't.

## Sounds

Sounds are tiny Web Audio recipes, not audio files. Installing one also brings
`SoundEngine` (`react-bits-sound`), which provides `useSound`:

```bash
npx shadcn@latest add @react-bits/SoundAdvance-TS
```

```tsx
import { useSound } from '@/components/sounds/react-bits-sound';
import advance from '@/components/sounds/advance';

export default function NextButton() {
  const play = useSound(advance);
  return <button onClick={play}>Next</button>;
}
```

If `react-bits-sound` is missing after an install, add
`@react-bits/SoundEngine-TS` (or `-JS`). The engine also exports
`setSoundVolume`, `setSoundMuted` and `preloadSound`.

Use sounds sparingly: one per meaningful action (send, complete, error), never
on hover or scroll. Always offer a mute, and never let sound be the only
feedback.

## Taste and performance

- **One hero effect per page.** Backgrounds built on `ogl`, `three`, `vgpu` or
  raw WebGL run a GPU loop every frame. Don't stack several on one screen. On
  long pages, mount them only while in view (IntersectionObserver) or use a
  static fallback image.
- **Respect reduced motion.** Check
  `window.matchMedia('(prefers-reduced-motion: reduce)')` and render a static
  state (plain text, a still background) when it's set, unless the component
  already handles it.
- **Text effects must stay readable and accessible.** Split, scramble and
  typewriter effects break text into many elements; keep the full string in an
  `aria-label` or visually hidden text, so screen readers read it once.
- **Bundle size:** `three` and `@react-three/*` are heavy. Lazy-load those
  components (`React.lazy` / `next/dynamic` with `ssr: false`).
- For deciding *whether* something should animate and how it should feel, use
  the `emil:animate` skill.

## License

MIT + Commons Clause: free for personal and commercial projects. You may
not sell the components themselves, e.g. repackaged as a component library or
template. Keep the installed files' headers.

## Refresh the catalogue

The catalogue was generated from the registry JSON in
`github.com/DavidHDev/react-bits` (`public/r/*.json`). If a component in a
request isn't listed, the library may have added it since. Check
`https://reactbits.dev/c/<category>` or the repo before saying it doesn't
exist.
