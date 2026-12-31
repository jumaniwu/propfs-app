# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Kontraktor (sistem kontraktor di PropFS — keluarga "One" bersama PropFS One & PMS One)
**Generated:** 2026-12-31 14:46:03
**Category:** Construction/Architecture
**Design Dials:** Variance 3/10 (Centered / Minimal) | Motion 2/10 (Subtle) | Density 8/10 (Dense / Dashboard)

---

> **Hasil verifikasi (diterapkan di `src/`, hanya di dalam kerangka `.tema-kontraktor`):**
> output generator diperiksa terhadap produk (alat kerja kontraktor yang padat data, dipakai di kantor dan di HP
> lapangan) dan terhadap dua produk saudaranya, PropFS One (`erp-propfs`) dan PMS One (`pms-alava`), yang dijalankan
> dengan data demo sebagai acuan.
>
> **Dipakai apa adanya:** pola *App Shell*, gaya *Minimalism & Swiss*, permukaan netral slate, garis 1px, dial kepadatan,
> dan arah warna *industrial grey + safety orange* (hasil `--domain color "construction contractor"`).
>
> **Diganti:**
> 1. Font Inter + Playfair Display (editorial/mewah) → **Fira Sans + Fira Code**, hasil `--domain typography`
>    "Dashboard Data" — sama dengan PropFS One, di-*self-host* lewat `@fontsource` (tanpa request ke Google Fonts).
> 2. Primary `#64748B` (abu) → **oranye `#C2410C`** (orange-700) sebagai warna merek: tombol utama, menu aktif, fokus.
>    Oranye asal `#EA580C` hanya 3.56:1 dengan teks putih; `#C2410C` 5.18:1. Abu tetap dipakai untuk permukaan.
> 3. Sidebar gelap **slate-900 `#0F172A`** — keluarga "One": PropFS One (sidebar gelap + teal), PMS One (sidebar biru tua);
>    produk kontraktor dibedakan oleh oranyenya.
>
> Halaman Feasibility Study dan halaman publik **tidak** memakai tema ini: warna `navy`/`gold` dijadikan variabel CSS
> dengan nilai bawaan yang sama persis, dan hanya ditimpa di dalam `.tema-kontraktor`.

## Global Rules

### Color Palette

| Role | Hex | CSS Variable / Tailwind |
|------|-----|-------------------------|
| Primary (merek) | `#C2410C` (orange-700) — *override, asal `#64748B`* | `--primary`, `gold` |
| Primary hover | `#9A3412` (orange-800) | — |
| On Primary | `#FFFFFF` (5.18:1) | `--primary-foreground` |
| Tint merek | `#FFF7ED` / `#FFEDD5` (orange-50/100) | `gold-lt` |
| Sidebar / teks tegas | `#0F172A` (slate-900) | `navy` |
| Sekunder gelap | `#334155` (slate-700) | `steel` |
| Background | `#F8FAFC` (slate-50) | `--background`, `cream` |
| Foreground | `#1E293B` (slate-800) | `--foreground` |
| Card | `#FFFFFF` | `--card` |
| Muted | `#F1F5F9` (slate-100) | `--muted` |
| Muted Foreground | `#475569` (slate-600, 7.6:1) | `--muted-foreground` |
| Border | `#E2E8F0` (slate-200), input `#CBD5E1` | `--border`, `--input` |
| Destructive | `#DC2626` | `--destructive` |
| Ring | `#C2410C` | `--ring` |

**Color Notes:** Industrial grey + safety orange. Teks sekunder minimal slate-500 (4.76:1) di latar putih.
Status tetap memakai warna semantik + teks/ikon (hijau-700 hadir/lunas, kuning-700 sebagian, merah-600 terlambat).

### Typography

- **UI / Heading / Body:** Fira Sans (400/500/600/700) — *override, asal Inter + Playfair Display*
- **Data / kode:** Fira Code (nomor dokumen, kode); angka tabel & rupiah memakai `tabular-nums`
- **Mood:** dashboard, data, precise, readable
- **Sumber:** `@fontsource/fira-sans`, `@fontsource/fira-code` (di-bundle)
- **Ukuran:** isian 16px di HP (iOS tidak memperbesar), teks antarmuka minimal 12px.

### Spacing Variables

*Density: 8/10 — Dense / Dashboard*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `2px` / `0.125rem` | Tight gaps |
| `--space-sm` | `4px` / `0.25rem` | Icon gaps, inline spacing |
| `--space-md` | `8px` / `0.5rem` | Standard padding |
| `--space-lg` | `12px` / `0.75rem` | Section padding |
| `--space-xl` | `16px` / `1rem` | Large gaps |
| `--space-2xl` | `24px` / `1.5rem` | Section margins |
| `--space-3xl` | `32px` / `2rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #EA580C;
  color: #000000;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #64748B;
  border: 2px solid #64748B;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #F8FAFC;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #64748B;
  outline: none;
  box-shadow: 0 0 0 3px #64748B20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Minimalism & Swiss Style

**Keywords:** Clean, simple, spacious, functional, white space, high contrast, geometric, sans-serif, grid-based, essential

**Best For:** Enterprise apps, dashboards, documentation sites, SaaS platforms, professional tools

**Key Effects:** Subtle hover (200-250ms), smooth transitions, sharp shadows if any, clear type hierarchy, fast loading

### Page Pattern

**Pattern Name:** App Shell (Sidebar + Filterable Data Table + Detail Panel)

- **Conversion Strategy:** Internal application workflow — optimize for scan speed, keyboard navigation, and data density rather than marketing conversion.
- **CTA Placement:** Toolbar action buttons (no marketing hero or trial CTA)
- **Section Order:** Sidebar / Top Navigation > Filter & Search Bar > KPI / Status Strip > Primary Data Table > Detail Panel

---

## Motion

**Scroll Reveal** (Subtle) — Trigger: scroll (viewport enter) | Duration: 300-400ms | Easing: `power1.out`

```js
gsap.from(el, { opacity: 0, y: 12, duration: 0.35, ease: 'power1.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' } });
```

**Framework notes:** Requires the ScrollTrigger plugin registered once via gsap.registerPlugin(ScrollTrigger); Use matchMedia('(prefers-reduced-motion: reduce)') to skip non-essential motion and render the final state immediately

- ✅ Keep the y offset small (8-16px) so it reads as a fade, not a slide
- ❌ Don't reveal below-the-fold content needed for SEO/crawlers as invisible-by-default without a no-JS fallback
- ⚡ toggleActions 'play none none reverse' avoids re-triggering on every scroll direction change

---

## Anti-Patterns (Do NOT Use)

- ❌ 2D-only layouts
- ❌ Poor image quality
- ❌ AI purple/pink gradients

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
