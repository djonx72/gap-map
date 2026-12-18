# GapMap Motion & Design Foundation

DESIGN RULES V2
- Palette and fonts unchanged. For MARKETING surfaces only (landing page) you may add hairline grids and dot fields (ink at 4–10%), contour/topographic line patterns as inline SVG, and ONE soft amber radial glow (≤14% opacity) behind the hero visual and the final CTA. Elsewhere gradients must be tonal, max two stops, with masked edges. No glassmorphism except the sticky nav's backdrop blur. App pages (dashboards, forms, quiz, insights) stay calm: motion there is feedback and continuity, never decoration.
- Depth: layered ink-tinted shadows, radius scale 8/12/16/24, 1px borders in slate at ~25%.
- Type: fluid clamp() scale, Fraunces at -0.02em tracking at display sizes, line length ≤68ch, tabular-nums for every figure, eyebrow labels 12px Inter 600 uppercase tracking .08em in slate.
- Icons: functional only (arrow, check, close, menu, chevron) as inline SVG, 1.5px stroke. No emoji, stock imagery, fake logos, testimonials or statistics. Illustrative data is visibly labelled "Sample data".

MOTION RULES
1. Animate only transform and opacity (plus paint-only colour/background/border/box-shadow on small elements). Never animate width, height, top, left, margin or padding. The single layout exception is accordion height via grid-template-rows 0fr→1fr. No `transition: all`. will-change only while animating.
2. Scroll effects use CSS scroll-driven animations (animation-timeline: view()/scroll()), Baseline since Firefox 159. The VISIBLE state is the base style. Hidden-initial states exist only inside `@supports (animation-timeline: view())` AND `@media (prefers-reduced-motion: no-preference)`. For IntersectionObserver-based reveals, hidden-initial states apply only under an `html.motion-ok` class that JS adds after mount. Content must never stay invisible if CSS or JS animation fails. Pattern: `.reveal{opacity:1} @supports (animation-timeline:view()){ .reveal{animation:rise linear both; animation-timeline:view(); animation-range:entry 0% entry 60%} }`
3. JS animation: anime.js v4 ONLY, named imports from 'animejs' (animate, createTimeline, stagger, svg, onScroll, utils). Never the v3 API (anime(), targets:, easing:, anime.timeline). Lazy-load it with a memoised dynamic import in client/src/lib/motion.js after first paint. No GSAP, Lenis, Framer Motion, AOS, Three.js, and no scroll hijacking.
4. Tokens: --ease-out cubic-bezier(.22,1,.36,1); --ease-in-out cubic-bezier(.65,0,0,1)-style standard curve; one `linear()` spring for press-release and popovers; durations 120/200/320/520ms; stagger step 50–70ms, capped so the total never exceeds 600ms.
5. prefers-reduced-motion: reduce → all non-essential motion off (no fades or transforms, no loops, CountUp shows the final value immediately, GapLine drawn instantly, view transitions disabled); state changes remain visible through colour and shape.
6. Ambient loops: at most one per viewport; pause when off-screen (IntersectionObserver), when document.hidden, and under reduced motion.
7. Hover effects are gated by @media (hover:hover) and (pointer:fine). Pointer-driven effects use passive listeners, rAF throttling and CSS variables.
8. Every entrance ≤600ms total. No animation may delay interaction. Animation never changes a displayed final value.

## Route Transitions & Back/Forward Caveat

- **Current router transition path**: React is `19.2.7` (< 19.3, so React `<ViewTransition>` is unavailable) and `react-router-dom` `7.18.0` runs in declarative `<BrowserRouter>` mode (where React Router's `viewTransition` prop is not supported; it requires Data Router mode). Native View Transitions API is therefore skipped at the router level, and `RouteTransitionBoundary` wraps `<Routes>` persistently to handle scroll-to-top (preserving `#hash`), reduced-motion gating, and a non-remounting 220ms cross-fade + 8px rise.
- **Back/forward navigation caveat**: Browser back/forward (`POP`) gestures in Safari/iOS and Chrome render native swipe previews and restore scroll positions automatically. Running a custom view transition or forcing `scrollTo(0, 0)` on `POP` navigations can conflict with those native previews or cause a double-animation flash. When upgrading to React 19.3 `<ViewTransition>` or React Router Data Router `viewTransition`, skip or differentiate `POP` navigations so native history gestures remain smooth.

