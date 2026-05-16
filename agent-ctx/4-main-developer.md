# Task 4: GuineaTender AI - Main Page UI

## Summary
Built the complete GuineaTender AI single-page application with sidebar navigation, 5 views, and tender detail panel. All functionality is working correctly including the critical bug fix for opening tender details from the Veille view.

## Files Created/Modified

### Core
- `/src/lib/store.ts` - Zustand store with navigation state, tender selection, search/filter state
- `/src/components/providers.tsx` - QueryClient + Toaster provider wrapper

### API Routes
- `/src/app/api/stats/route.ts` - Updated existing stats API (was pre-existing)
- `/src/app/api/tenders/route.ts` - Tenders CRUD with search, filters, pagination
- `/src/app/api/tenders/[id]/route.ts` - Single tender GET/PATCH
- `/src/app/api/alerts/route.ts` - Updated to return `{ alerts, unreadCount }` format
- `/src/app/api/alerts/[id]/route.ts` - Alert PATCH (mark read/unread)
- `/src/app/api/categories/route.ts` - Categories listing
- `/src/app/api/regions/route.ts` - Regions listing
- `/src/app/api/analyses/route.ts` - AI analyses CRUD

### Components
- `/src/components/app-sidebar.tsx` - Sidebar with navigation, emerald theme, unread alerts badge
- `/src/components/dashboard-view.tsx` - Stats cards, bar/pie/line charts, recent tenders
- `/src/components/veille-view.tsx` - **CRITICAL** - Tender list with search/filters, onClick opens detail
- `/src/components/tender-detail.tsx` - Sheet panel with full tender details + AI analysis
- `/src/components/analyse-view.tsx` - AI analysis with score gauge, text/tender analysis
- `/src/components/alertes-view.tsx` - Alert center with read/unread, type icons
- `/src/components/favoris-view.tsx` - Favorite tenders grid with remove action

### Updated
- `/src/app/layout.tsx` - Added QueryProvider, French lang, updated metadata
- `/src/app/page.tsx` - Full SPA with sidebar, conditional view rendering, tender detail sheet
- `/prisma/seed.ts` - Comprehensive seed data with 12 tenders, 8 alerts, 8 categories

## Critical Bug Fix
The bug "je ne peux ouvrir les appels d'offres sur veille" was fixed by:
1. In `veille-view.tsx`: Each tender card has `onClick={() => handleTenderClick(tender.id)}` which calls `setSelectedTenderId(tender.id)` and `setShowTenderDetail(true)`
2. In `tender-detail.tsx`: Sheet is controlled by `showTenderDetail` and `selectedTenderId` from Zustand store
3. In `page.tsx`: TenderDetail component is always mounted so it responds to state changes immediately

## Styling
- Primary color: Emerald/green (Guinea national color) throughout
- Responsive grid layouts (1→2→3 columns)
- Loading skeletons, empty states, hover effects
- Dark mode compatible

## Data
- 28 tenders in database (16 pre-existing + 12 from seed)
- All tenders now have AI scores
- 13 alerts (10 unread)
- 13 categories
