# Brand & Visual Identity

## Dooniq: Qubi

The selected Dooniq mascot is **Qubi** (pronounced **KYOO-bee**): a confident, sculpted indigo Q-shaped companion.
Its open counter expresses possibility; its decisive tail connects the character to the final
letter of Dooniq and to the act of making an idea your own. The brand promise is
**Inspire. Customize. Own.** This is a design interpretation, not an invented origin of the name.

Use **"Qubi - your creative companion"** for the character and **"Ask Qubi"** for the planned
AI chat assistant. The assistant is a future role, not a feature shipped by this identity update.
Dooniq remains the platform name.

### Identity system

- **Mark:** a simple Q with an open counter and a flat-ended diagonal tail. Use this, not the full mascot, for small icons.
- **Wordmark:** custom lowercase vector lettering; no installed font is needed.
- **Mascot:** a fuller, friendly Blender character with short velvet microfibers, a clean expressive face, warm hazel irises, soft brows, a gentle smile, and sturdy limbs. Keep its silhouette clearly Q-shaped, non-anatomical, positive, and family-friendly. The simplified SVG remains a print asset, not the web hero.
- **Palette:** electric indigo `#5B4BFF`, midnight ink `#17152B`, canvas `#F6F3EC`, apricot `#FFA778`.
- Use the announcement banner's charcoal `#1D1D1F` for the product header/footer logos, not pure black; retain the existing indigo and reversed variants elsewhere.
- Use white or ink for one-color reproduction. Keep apricot as a supporting accent, not small text on white.
- Keep clear space of at least one quarter of the mark's width. Minimum mark size: 16px. Minimum full lockup width: 114px.
- Do not stretch, rotate, add glow to, or place the logo over busy imagery. Character shading must not carry over into the flat logo.
- The product navigation, footer, favicon, and Studio promotion use Dooniq's identity. **ProductDesignOS retains its separate P mark and favicon.** Existing category accents are unchanged.

### Assets and motion

Preview the system, test playback/reduced motion, and download assets at **`/brand`**.
The artwork is in [`apps/web/public/brand`](../apps/web/public/brand):
[Q mark](../apps/web/public/brand/dooniq-mark.svg),
[wordmark](../apps/web/public/brand/dooniq-wordmark.svg), and
[flat Qubi mascot](../apps/web/public/brand/shapemaker.svg).
Import these SVGs into Figma; the lettering is already outlined.

The web mascot uses [a rendered portrait](../apps/web/public/brand/shapemaker.png)
and [an eight-second transparent VP9 WebM performance](../apps/web/public/brand/shapemaker-create.webm).
The [editable Blender scene](../apps/web/public/brand/shapemaker.blend) includes geometry,
procedural material, lighting, camera, and baked animation; it needs no automatic Python execution.
The portrait, poster, and video all carry **real alpha transparency**. There is no floor, backdrop,
color key, or solid CSS panel behind the character. The video has no audio.
H.264/MP4 is not distributed because it would flatten this transparency.
Existing `shapemaker` asset URLs, component filenames, and build-script paths remain stable for
compatibility. All public-facing copy, accessibility labels, artwork titles, and download filenames use Qubi.
The [Instagram post pack](../apps/web/public/brand/qubi-instagram-posts.zip) contains the three
approved campaign designs with Qubi naming and ready-to-use captions.

[`DooniqLogo`](../apps/web/src/components/dooniq-logo.tsx) references these SVGs rather than maintaining another copy of the paths.
The [mascot component](../apps/web/src/components/shapemaker.tsx) plays a deliberate activity:

1. **Inspire:** lift and inspect a blank tile.
2. **Customize:** hold the tile while a stylus draws a sunrise and two waves.
3. **Own:** turn the completed design toward the viewer, brighten the smile, and lift the drawing hand in a small celebratory "ta-da."

The performance is 192 frames at 24fps. The pen follows the visible stroke's arc-length progress,
and the hands remain attached to the arms and props. There is no CSS rocking or floating animation.
The video autoplays at 35% visibility and loops continuously using native video playback.
Manual pause and return-to-portrait actions are respected; visibility callbacks do not restart a paused activity.
Pause, resume, replay, and return-to-portrait controls are available on both the brand page and homepage.
The Studio link is separate from these controls; there are no buttons nested in links.
Reduced-motion preferences keep the neutral portrait visible and stop any pending or active playback.
Autoplay restrictions and media errors are explained in the UI rather than silently ignored.
Browsers differ in WebM alpha support. The component checks an actual decoded frame before revealing
the video; if alpha is dropped or cannot be verified, it keeps the clean PNG portrait visible and
explains the limitation. This prevents a black rectangle from appearing in unsupported browsers.

After editing the master logo SVGs, run:

```sh
npm run brand:export
npm run brand:export -- --check
```

This regenerates the primary/ink/white lockups and favicon.
The superseded tilting SVG animation is no longer generated or distributed.

### Rebuilding the 3D assets

[`scripts/build-shapemaker.py`](../scripts/build-shapemaker.py) builds and renders the scene
using Blender's bundled Python. It is verified with Blender 5.2 LTS and does not require a separate Python installation.
The script requires a background process and will not run inside an open interactive Blender project.

For the Microsoft Store installation, use the registered `blender-launcher.exe` alias, not the protected executable under WindowsApps:

```powershell
$builder = (Resolve-Path .\scripts\build-shapemaker.py).Path
$work = Join-Path $env:TEMP "dooniq-qubi-render"
blender-launcher.exe --background --factory-startup --python-exit-code 1 --python $builder -- --mode preview --work-dir $work
blender-launcher.exe --background --factory-startup --python-exit-code 1 --python $builder -- --mode render --work-dir $work
```

For a standard installation, substitute `blender` for `blender-launcher.exe`.
Run one mode at a time. The Store launcher may return before Blender finishes;
wait for `status.json` to report `phase: complete` before starting the next command.
Preview mode produces neutral, inspection, drawing, and reveal stills in the work directory.
Render mode writes the RGBA portrait, RGBA poster, alpha WebM, and compressed Blender scene to the work
directory, then replaces the published assets only after the render finishes. The saved scene includes
the tapered microfiber geometry, iris materials, expression animation, and all drawing/celebration poses.
Check the work directory's `status.json` for `phase: complete`; errors are recorded in `render.log`.
Playback uses native video, with a one-pixel canvas read only to verify alpha support. It needs no
animation library, WebGL scene, or external image service.
Trademark/name clearance remains a separate pre-launch step.

## Earlier product UI explorations

The options below record the earlier UI direction discussion, not alternative approved Dooniq logos.

The old brief (`PROMPT_Claude.md`) locked in a single aesthetic (charcoal + neon cyan/magenta, tech/SaaS-coded) for a logo-demo MVP. Now that scope spans common digital and physical-product design formats (ads, banners, thumbnails, posters, wall art, brand assets, apparel graphics, gifts, and mockups), it's worth deciding deliberately whether that aesthetic still fits, since it currently reads as "AI dev tool" more than "design platform for your taste."

Current tokens for reference (`packages/ui/src/tokens.ts`): charcoal `#0B0F14`, glass `#F7F8FA`, cyan `#00E5FF`, magenta `#FF4DA6`, lime `#B6F36A`.

## Option A — "Signal" (keep current direction)

Dark, high-contrast, neon-on-charcoal, glass panels, tech-forward. Lowest effort (zero rework of existing tokens/components).

- Pros: nothing to redo, feels premium/futuristic, matches the existing AI-logo-demo positioning.
- Cons: reads as a dev/AI tool, not a broad design platform for creators, individuals, and brands; neon-on-black can feel cold for warmer formats like wall art, gifts, and decor.
- Best if: we stay logo/branding-led and treat other formats as secondary for a while.

## Option B — "Studio Light" (editorial, warm, human-first)

Warm neutral paper/linen background tones, high-quality photography-led, serif/sans pairing (editorial magazine feel), a single confident accent color (e.g., deep terracotta or ink-blue) instead of dual neon. Feels like a design magazine crossed with a marketplace (closer to Houzz/Kinfolk than a SaaS dashboard).

- Pros: feels human and craft-led, scales naturally across digital creatives, product mockups, wall art, gifts, decor, and brand assets, broader mainstream appeal.
- Cons: full token/component rework; loses the current "futuristic AI" signal that differentiates from Pinterest.
- Best if: broad consumer appeal and "taste/story" positioning matters more than "AI-powered" positioning.

## Option C — "Adaptive Canvas" (recommended)

A **neutral, premium dark-mode base** (kept close to current charcoal/glass system for the app/studio, where "AI-powered" *should* still show through) combined with a **per-category accent color** instead of a single fixed neon duo — so Ads, Thumbnails, Posters, Brand Assets, Apparel Graphics, Gifts, and Wall Art each get a distinct, on-brand accent drawn from one curated palette family, applied consistently via `Category.accentColor` (ties directly into the `Category` entity in [06-data-model.md](06-data-model.md)). The landing page itself uses a slightly warmer, more editorial hero (large photography/design imagery, less "terminal glow") than the in-app studio, so first impressions feel like a design platform, and the product itself still feels technical/premium once inside.

- Pros: solves the "feels like an AI logo tool" problem without a full rebuild — keep dark charcoal base + glass panels (reuse ~70% of existing tokens/components), add a small accent-per-category system, restyle only the landing hero to be warmer/editorial.
- Cons: slightly more design system work than Option A (need an accent-color scale + per-category mapping); requires care so it doesn't look inconsistent.
- Best if (this is our situation): broad multi-format design platform from the start, small team, want to reuse existing `packages/ui` work rather than start over.

## Recommendation: Option C

### Token updates (additive, non-breaking to existing components)

```ts
// packages/ui/src/tokens.ts (additive)
export const tokens = {
  color: {
    // existing base kept as the app/studio "signal" layer
    charcoal: "#0B0F14",
    obsidian: "#111827",
    glass: "#F7F8FA",
    line: "rgba(247,248,250,0.14)",
    gray: "#9AA3B2",

    // NEW: landing/editorial warm-neutral layer
    paper: "#F5F1EA",
    ink: "#14110D",

    // NEW: category accent palette (assign 1 per Category row)
    accent: {
      ads: "#00E5FF",        // cyan — sharp, high-signal campaign work
      thumbnails: "#FF4DA6", // magenta — bold, creator/video energy
      posters: "#E8B23A",    // warm gold — editorial/display
      apparel: "#B6F36A",    // lime — merch/streetwear energy
      wallArt: "#7FA37A",    // sage — calm, home/decor
      brand: "#8EA7FF",      // blue-violet — business/identity
      gifts: "#F97373"       // coral — personal and celebratory
    }
  }
} as const;
```

### Typography

- Keep Inter for UI/product (already in `globals.css`).
- Add one confident display serif or high-contrast grotesk for landing headlines only (e.g., "Fraunces" or "Instrument Serif") to add the editorial/human warmth Option B wanted, without touching the in-app UI font.

### Imagery

- Landing/marketing: real, high-quality photography and finished design outcomes (ads in context, thumbnails, wall posters, apparel/gift mockups, logos/brand assets in use) — not just AI-generation screenshots.
- In-app/studio: keep the current glass/neon "AI at work" feel.

### Motion

- Landing: subtle parallax/scroll-reveal, restrained (matches "premium, not gimmicky" tone from the original brief).
- Studio: keep the existing "crafting your variants" progress motion language.

This direction is a design decision, not a technical lock-in — it's cheap to swap since everything routes through `packages/ui` tokens.
