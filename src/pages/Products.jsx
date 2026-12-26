import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CircleAlert,
  ChevronDown,
  Grid2x2,
  Layers3,
  List,
  ListFilter,
  PackageCheck,
  PackageSearch,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { fetchActiveFlashSales, fetchProducts, peekStorefrontCatalog } from "../lib/api";
import { getCatalogProductsCache, saleDiscounts } from "../lib/catalogCache";
import { warn } from "../lib/log";
import CatalogCardSkeleton from "../components/CatalogCardSkeleton";
import CatalogFilterSidebar from "../components/CatalogFilterSidebar";
import EmptyState from "../components/EmptyState";
import FlashSaleBanner from "../components/FlashSaleBanner";
import { CatalogHero } from "../components/StorefrontHero";

import { usePageMeta } from "../hooks/usePageMeta";
import { useAdaptiveMotion } from "../hooks/useAdaptiveMotion";
import { formatIDR, getCatalogPriceRange, getProductIconTone, formatCatalogPlanSummary, classifyStock, isKnownOutOfStock } from "../lib/format";
import { buildStoreInsights } from "../lib/storeInsights";
import {
  CATALOG_LINE_FILTERS,
  STUDENT_INTENT_FILTERS,
  countCatalogLines,
  resolveProductCategory,
  getCatalogFilterLabel,
  matchesCatalogLineFilters,
} from "../lib/productCategories";
import { clearSearchHistory, getSearchHistory, pushSearchHistory } from "../lib/searchHistory";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { useDebounce } from "../hooks/useDebounce";
import { useSwipeToDismiss } from "../hooks/useSwipeToDismiss";
import { loadPage, prefetchRoute } from "../lib/routePrefetch";
import { commitViewTransition, handleViewTransitionLinkClick } from "../lib/viewTransition";
import {
  peekSavedScroll,
  clearSavedScroll,
  restoreCatalogScroll,
  saveScrollY,
  isCatalogProductLink,
  slugFromCatalogProductLink,
} from "../hooks/useScrollMemory";

const DAY_MS = 24 * 60 * 60 * 1000;
// "Produk baru" = ditambahkan dalam N hari terakhir.
const NEW_PRODUCT_DAYS = 30;
const RESTOCK_DAYS = 7;
const SORT_LABELS = {
  popular: "Paling laris",
  reco: "Rekomendasi",
  name: "Nama A-Z",
  name_desc: "Nama Z-A",
  price_asc: "Termurah",
  price_desc: "Termahal",
  stock_desc: "Stok Terbanyak",
};

const DEFAULT_SORT = "popular";
/** Initial catalog batch - keeps mobile DOM/paint light; expand via "Muat lagi". */
const CATALOG_BATCH = 12;

function CatalogSort({ value, onChange, inSheet = false }) {
  return (
    <div className={inSheet ? "catalog-sheetSort" : "catalog-contentSortWrap"}>
      {!inSheet && <ListFilter size={15} className="catalog-contentSortIcon" aria-hidden="true" />}
      <select
        className={`input catalog-sortSelect ${inSheet ? "catalog-filterSelect" : "catalog-contentSort"}`}
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-label={inSheet ? "Urutkan hasil" : "Urutkan produk"}
      >
        {Object.entries(SORT_LABELS).map(([key, label]) => (
          <option key={key} value={key}>{label}</option>
        ))}
      </select>
      <span className="catalog-sortArrow" aria-hidden="true"><ChevronDown size={14} /></span>
    </div>
  );
}

function clamp(n, min, max) {
  const value = Number(n);
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function toTime(value) {
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function formatCompactIDR(n) {
  const value = Number(n || 0);
  if (!Number.isFinite(value)) return "0";
  if (value >= 1000000) return `${Math.round(value / 100000) / 10}jt`;
  if (value >= 1000) return `${Math.round(value / 100) / 10}k`;
  return String(value);
}


function Range({ min, max, valueMin, valueMax, step = 1000, onChange }) {
  const left = max <= min ? 0 : ((valueMin - min) / (max - min)) * 100;
  const right = max <= min ? 100 : ((valueMax - min) / (max - min)) * 100;
  const trackStyle = {
    "--range-left": `${left}%`,
    "--range-right": `${right}%`,
  };

  return (
    <div className="catalog-range" aria-label="Filter harga">
      <div className="catalog-rangeTrack" style={trackStyle} />
      <input
        className="catalog-rangeInput is-min"
        type="range"
        min={min}
        max={max}
        step={step}
        value={valueMin}
        onChange={(e) => {
          const nextMin = Number(e.target.value);
          onChange?.({ min: Math.min(nextMin, valueMax), max: valueMax });
        }}
        aria-label="Harga minimum"
      />
      <input
        className="catalog-rangeInput is-max"
        type="range"
        min={min}
        max={max}
        step={step}
        value={valueMax}
        onChange={(e) => {
          const nextMax = Number(e.target.value);
          onChange?.({ min: valueMin, max: Math.max(nextMax, valueMin) });
        }}
        aria-label="Harga maksimum"
      />

      <div className="catalog-rangeValues">
        <span>{formatCompactIDR(valueMin)}</span>
        <span>-</span>
        <span>{formatCompactIDR(valueMax)}</span>
      </div>
    </div>
  );
}

function FilterPanel({
  cats,
  toggleCat,
  inStockOnly,
  setInStockOnly,
  newOnly,
  setNewOnly,
  restockOnly,
  restockAvailable,
  setRestockOnly,
  priceBounds,
  price,
  setPrice,
  sort,
  setSort,
  view,
  setView,
  onReset,
  variant = "sidebar",
  showViewToggle = true,
  showSort = true,
  showReset = true,
  showCategories = true,
  idPrefix = "",
  categoryCounts = {},
}) {
  const generatedPrefix = useId().replace(/:/g, "");
  const prefix = idPrefix || `catalog-${generatedPrefix}`;
  const readyToggleId = `${prefix}-ready`;
  const newToggleId = `${prefix}-new`;
  const restockToggleId = `${prefix}-restock`;
  const isSheet = variant === "sheet";

  return (
    <div className={`catalog-filter ${isSheet ? "is-sheet" : "is-sidebar"}`}>
      {showCategories ? (
        <section className="catalog-filterSection">
          <header className="catalog-filterSectionHead">
            <span className="catalog-filterLabel">Kategori</span>
          </header>
          <div className="catalog-chipGrid">
            {CATALOG_LINE_FILTERS.map((category) => {
              const Icon = category.icon;
              const active = cats.includes(category.key);
              const count = categoryCounts[category.key] || 0;
              return (
                <button
                  key={category.key}
                  type="button"
                  className={`catalog-chip ${active ? "active" : ""}`}
                  onClick={() => toggleCat(category.key)}
                  aria-pressed={active}
                >
                  <Icon size={14} />
                  <span>{category.label}</span>
                  {count > 0 && <span className="catalog-chip-count">{count}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="catalog-filterSection" style={{ "--section-i": 1 }}>
        <header className="catalog-filterSectionHead">
          <span className="catalog-filterLabel">Status</span>
        </header>
        <div className="catalog-toggleGroup">
          <label className="catalog-toggleItem" htmlFor={readyToggleId}>
            <span className="catalog-toggleItemText">
              <span className="catalog-toggleItemTitle">Tersedia</span>
              <span className="catalog-toggleItemHint">Ada paket yang bisa dipesan</span>
            </span>
            <span className="catalog-toggle">
              <input
                id={readyToggleId}
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
              />
              <span className="catalog-toggleUi" aria-hidden="true" />
            </span>
          </label>

          <label className="catalog-toggleItem" htmlFor={newToggleId}>
            <span className="catalog-toggleItemText">
              <span className="catalog-toggleItemTitle">Baru ditambahkan</span>
              <span className="catalog-toggleItemHint">{`Masuk katalog ${NEW_PRODUCT_DAYS} hari terakhir`}</span>
            </span>
            <span className="catalog-toggle">
              <input id={newToggleId} type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} />
              <span className="catalog-toggleUi" aria-hidden="true" />
            </span>
          </label>

          {restockAvailable && (
            <label className="catalog-toggleItem" htmlFor={restockToggleId}>
              <span className="catalog-toggleItemText">
                <span className="catalog-toggleItemTitle">Stok ditambah</span>
                <span className="catalog-toggleItemHint">{`Dalam ${RESTOCK_DAYS} hari terakhir`}</span>
              </span>
              <span className="catalog-toggle">
                <input
                  id={restockToggleId}
                  type="checkbox"
                  checked={restockOnly}
                  onChange={(e) => setRestockOnly(e.target.checked)}
                />
                <span className="catalog-toggleUi" aria-hidden="true" />
              </span>
            </label>
          )}
        </div>
      </section>

      <section className="catalog-filterSection" style={{ "--section-i": 2 }}>
        <header className="catalog-filterSectionHead">
          <span className="catalog-filterLabel">Harga</span>
        </header>
        <Range
          min={priceBounds.min}
          max={priceBounds.max}
          valueMin={price.min}
          valueMax={price.max}
          step={1000}
          onChange={(next) => setPrice(next)}
        />
      </section>

      {showSort ? (
        <section className="catalog-filterSection" style={{ "--section-i": 3 }}>
          <header className="catalog-filterSectionHead">
            <span className="catalog-filterLabel">Urutkan</span>
          </header>
          <CatalogSort value={sort} onChange={setSort} inSheet />
        </section>
      ) : null}

      {showViewToggle ? (
        <section className="catalog-filterSection catalog-filterSection--view" style={{ "--section-i": 4 }}>
          <header className="catalog-filterSectionHead">
            <span className="catalog-filterLabel">Tampilan</span>
          </header>
          <div className="catalog-viewSwitch" data-view={view}>
            <span className="catalog-viewPill" aria-hidden="true" />
            <button
              type="button"
              className={`catalog-viewBtn ${view === "grid" ? "active" : ""}`}
              onClick={() => setView("grid")}
              aria-pressed={view === "grid"}
            >
              <Grid2x2 size={15} />
              <span>Grid</span>
            </button>
            <button
              type="button"
              className={`catalog-viewBtn ${view === "list" ? "active" : ""}`}
              onClick={() => setView("list")}
              aria-pressed={view === "list"}
            >
              <List size={15} />
              <span>List</span>
            </button>
          </div>
        </section>
      ) : null}

      {showReset ? (
        <div className="catalog-filterResetRow">
          <button type="button" className="btn btn-ghost btn-wide" onClick={onReset}>
            Reset
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function Products() {
  const navigate = useNavigate();
  const motionMode = useAdaptiveMotion();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [savedScroll] = useState(() => {
    const saved = peekSavedScroll();
    return saved?.search === location.search ? saved : null;
  });
  const [initial] = useState(() => {
    const cached = peekStorefrontCatalog();
    const preview = savedScroll ? getCatalogProductsCache() : null;
    return {
      products: cached.products || preview,
      flashSales: cached.flashSales,
      fresh: Boolean(cached.products && cached.flashSales),
    };
  });
  const [loading, setLoading] = useState(!initial.products);
  const [products, setProducts] = useState(initial.products || []);
  const [flashSaleMap, setFlashSaleMap] = useState(() => saleDiscounts(initial.flashSales));
  const [error, setError] = useState("");
  const [cats, setCats] = useState(() => {
    if (params.get("cats")) return params.get("cats").split(",").filter(Boolean);
    // Alias: /produk?line=academic (used by home academic CTA)
    const line = params.get("line");
    if (line === "academic" || line === "app_premium") return [line];
    return [];
  });
  const [inStockOnly, setInStockOnly] = useState(() => params.get("ready") === "1");
  const [newOnly, setNewOnly] = useState(() => params.get("new") === "1");
  const [restockOnly, setRestockOnly] = useState(() => params.get("restock") === "1");
  const [sort, setSort] = useState(() => {
    const requestedSort = params.get("sort");
    return Object.hasOwn(SORT_LABELS, requestedSort) ? requestedSort : DEFAULT_SORT;
  });
  const [view, setView] = useState(() => params.get("view") || "grid");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filtersSheetMounted, setFiltersSheetMounted] = useState(false);
  const [filtersSheetVisible, setFiltersSheetVisible] = useState(false);
  const [price, setPrice] = useState({
    min: Number(params.get("pmin")) || 0,
    max: Number(params.get("pmax")) || 0,
  });
  const [localPrice, setLocalPrice] = useState(price);
  const [priceReady, setPriceReady] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const prevFilterSigRef = useRef("");
  const pendingScrollRef = useRef(savedScroll);

  const qParam = params.get("q") || "";
  const [query, setQuery] = useState(qParam);
  const debouncedQuery = useDebounce(query, 300);
  const searchRef = useRef(null);
  const searchWrapRef = useRef(null);
  const sheetRef = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const catalogListboxId = "catalog-search-listbox";


  const [viewMorph, setViewMorph] = useState(false);
  const prevViewRef = useRef(view);
  const [visibleCount, setVisibleCount] = useState(CATALOG_BATCH);
  const openFilters = useCallback(() => setFiltersOpen(true), []);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const filterSheetSwipe = useSwipeToDismiss({
    containerRef: sheetRef,
    onClose: closeFilters,
    disabled: !filtersSheetVisible,
  });

  // A swipe across a card is not a navigation. Capture only the final click,
  // before the router changes scrollY, including keyboard activation.
  function rememberCatalogScroll(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const href = event.target.closest("a[href]")?.getAttribute("href");
    if (isCatalogProductLink(href)) saveScrollY({ slug: slugFromCatalogProductLink(href) });
  }

  useEffect(() => {
    if (filtersOpen) {
      setFiltersSheetMounted(true);
      let raf = window.requestAnimationFrame(() => {
        raf = window.requestAnimationFrame(() => setFiltersSheetVisible(true));
      });
      return () => window.cancelAnimationFrame(raf);
    }

    setFiltersSheetVisible(false);
    const timer = window.setTimeout(() => setFiltersSheetMounted(false), 320);
    return () => window.clearTimeout(timer);
  }, [filtersOpen]);

  useEffect(() => {
    if (!filtersSheetMounted || typeof document === "undefined") return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [filtersSheetMounted]);

  useDialogA11y({
    open: filtersSheetMounted && filtersSheetVisible,
    containerRef: sheetRef,
    onClose: closeFilters,
    initialFocusSelector: ".catalog-sheetClose",
  });

  usePageMeta({
    title: "Katalog",
    description: "Katalog langganan premium - cari, bandingin, langsung checkout.",
  });

  useEffect(() => {
    let alive = true;
    if (!navigator.connection?.saveData && !(navigator.deviceMemory <= 2)) {
      loadPage("productDetail").catch(() => {});
    }
    if (initial.fresh) return;

    (async () => {
      try {
        const [data, flashSales] = await Promise.all([
          fetchProducts(),
          fetchActiveFlashSales({ useCache: true }).catch(() => []),
        ]);
        if (!alive) return;
        setProducts(data);
        setFlashSaleMap(saleDiscounts(flashSales));
      } catch (e) {
        warn(e);
        if (!alive) return;
        if (!initial.products) setError("Gagal memuat produk.");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [initial]);

  const applySearchTerm = useCallback((term) => {
    const value = String(term || "").trim();
    if (!value) return;
    setQuery(value);
    pushSearchHistory(value);
    setSearchOpen(false);
    setActiveSuggestionIndex(-1);
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setSearchSuggestions(searchOpen ? getSearchHistory() : []);
      return;
    }
    const term = query.trim().toLowerCase();
    const words = [];
    (products || []).forEach((product) => {
      if (product?.name) words.push(product.name);
      (product?.product_variants || []).forEach((variant) => {
        if (variant?.name) words.push(`${product.name} – ${variant.name}`);
      });
    });
    const unique = Array.from(new Set(words.map((w) => String(w).trim()).filter(Boolean)));
    setSearchSuggestions(unique.filter((x) => x.toLowerCase().includes(term)).slice(0, 5));
  }, [query, products, searchOpen]);

  useEffect(() => {
    if (activeSuggestionIndex >= searchSuggestions.length) {
      setActiveSuggestionIndex(-1);
    } else if (activeSuggestionIndex >= 0) {
      const el = document.getElementById(`${catalogListboxId}-option-${activeSuggestionIndex}`);
      el?.scrollIntoView?.({ block: "nearest" });
    }
  }, [activeSuggestionIndex, searchSuggestions.length]);

  useEffect(() => {
    const onDoc = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchOpen(false);
        setActiveSuggestionIndex(-1);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  useEffect(() => {
    if (prevViewRef.current === view) return undefined;
    setViewMorph(true);
    const timer = window.setTimeout(() => setViewMorph(false), 300);
    prevViewRef.current = view;
    return () => window.clearTimeout(timer);
  }, [view]);

  const filterSignature = useMemo(
    () =>
      [
        debouncedQuery,
        cats.join(","),
        inStockOnly ? 1 : 0,
        newOnly ? 1 : 0,
        restockOnly ? 1 : 0,
        sort,
        price.min,
        price.max,
        view,
      ].join("|"),
    [debouncedQuery, cats, inStockOnly, newOnly, restockOnly, sort, price.min, price.max, view]
  );

  useEffect(() => {
    if (loading || !priceReady) return undefined;
    if (!prevFilterSigRef.current) {
      prevFilterSigRef.current = filterSignature;
      return undefined;
    }
    if (prevFilterSigRef.current === filterSignature) return undefined;
    prevFilterSigRef.current = filterSignature;
    setIsFiltering(true);
    const timer = window.setTimeout(() => setIsFiltering(false), 140);
    return () => window.clearTimeout(timer);
  }, [filterSignature, loading, priceReady]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target?.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea") return;
        e.preventDefault();
        searchRef.current?.focus?.();
      }
      if (e.key === "Escape" && filtersOpen) setFiltersOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  // searchRef adalah ref stabil, tidak perlu di deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersOpen]);

  const enriched = useMemo(() => {
    return (products || []).map((product) => {
      const vars = (product?.product_variants || [])
        .slice()
        .filter((variant) => variant?.is_active !== false)
        .sort((a, b) => (a?.sort_order || 0) - (b?.sort_order || 0));

      const priceRange = getCatalogPriceRange(vars, flashSaleMap);

      const isAvailable = priceRange.inStockCount > 0;
      const hasExplicitStock = vars.some((v) => v?.stock != null && v?.stock !== "");
      const totalStock = hasExplicitStock
        ? vars.reduce((sum, variant) => sum + Number(variant?.stock || 0), 0)
        : null;

      const latestRestockTs = vars
        .filter((variant) => !isKnownOutOfStock(variant))
        .reduce((maxTs, variant) => Math.max(maxTs, toTime(variant?.restocked_at)), 0);

      return {
        ...product,
        _vars: vars,
        _readyCount: priceRange.inStockCount,
        _isAvailable: isAvailable,
        _hasExplicitStock: hasExplicitStock,
        _minPrice: priceRange.minPrice,
        _maxPrice: priceRange.maxPrice,
        _stock: totalStock ?? 0,
        _sold: vars.reduce((sum, variant) => sum + Number(variant?.sold_count || 0), 0),
        _createdAtTs: toTime(product?.created_at),
        _latestRestockTs: latestRestockTs,
      };
    });
  }, [products, flashSaleMap]);

  const restockAvailable = enriched.some((p) =>
    p._vars.some((v) => Object.hasOwn(v, "restocked_at"))
  );
  useEffect(() => {
    if (enriched.length && !restockAvailable) setRestockOnly(false);
  }, [enriched.length, restockAvailable]);

  const priceBounds = useMemo(() => {
    const minPrices = enriched.map((item) => item._minPrice).filter((value) => Number.isFinite(value) && value > 0);
    const maxPrices = enriched.flatMap((item) => (item._vars || []).map((v) => Number(v?.price_idr || 0))).filter((value) => Number.isFinite(value) && value > 0);
    if (!minPrices.length || !maxPrices.length) return { min: 0, max: 0 };
    return { min: Math.min(...minPrices), max: Math.max(...maxPrices) };
  }, [enriched]);

  useLayoutEffect(() => {
    if (!priceReady && priceBounds.max > 0) {
      const pminParam = Number(params.get("pmin"));
      const pmaxParam = Number(params.get("pmax"));
      const nextMin = pminParam > 0 ? clamp(pminParam, priceBounds.min, priceBounds.max) : priceBounds.min;
      const nextMax = pmaxParam > 0 ? clamp(pmaxParam, priceBounds.min, priceBounds.max) : priceBounds.max;
      const initialPrice = {
        min: Math.min(nextMin, nextMax),
        max: Math.max(nextMin, nextMax),
      };
      setPrice(initialPrice);
      setLocalPrice(initialPrice);
      setPriceReady(true);
    }
  }, [priceBounds.min, priceBounds.max, priceReady, params]);

  useEffect(() => {
    if (!priceReady) return;
    setPrice((prev) => ({
      min: clamp(prev.min, priceBounds.min, priceBounds.max),
      max: clamp(prev.max, priceBounds.min, priceBounds.max),
    }));
  }, [priceBounds.min, priceBounds.max, priceReady]);

  useEffect(() => {
    setLocalPrice((prev) => {
      if (prev.min !== price.min || prev.max !== price.max) {
        return price;
      }
      return prev;
    });
  }, [price]);

  const debouncedPrice = useDebounce(localPrice, 300);
  useEffect(() => {
    if (debouncedPrice.max > 0) setPrice(debouncedPrice);
  }, [debouncedPrice]);

  useEffect(() => {
    const nextParams = new URLSearchParams(params);

    const qNext = String(query || "").trim();
    if (qNext) nextParams.set("q", qNext);
    else nextParams.delete("q");

    if (cats.length) nextParams.set("cats", cats.join(","));
    else nextParams.delete("cats");

    if (inStockOnly) nextParams.set("ready", "1");
    else nextParams.delete("ready");

    if (newOnly) nextParams.set("new", "1");
    else nextParams.delete("new");

    if (restockOnly) nextParams.set("restock", "1");
    else nextParams.delete("restock");

    if (sort !== DEFAULT_SORT) nextParams.set("sort", sort);
    else nextParams.delete("sort");

    if (view !== "grid") nextParams.set("view", view);
    else nextParams.delete("view");

    if (priceReady && priceBounds.max > 0) {
      if (price.min > priceBounds.min) nextParams.set("pmin", price.min);
      else nextParams.delete("pmin");
      if (price.max < priceBounds.max) nextParams.set("pmax", price.max);
      else nextParams.delete("pmax");
    }

    if (nextParams.toString() !== params.toString()) setParams(nextParams, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, cats, inStockOnly, newOnly, restockOnly, sort, view, price, priceReady, priceBounds]);

  function toggleCat(key) {
    setCats((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  }

  function setSoloCategory(key) {
    setCats((prev) => (prev.length === 1 && prev[0] === key ? [] : [key]));
  }

  function resetFilters() {
    setQuery("");
    setCats([]);
    setInStockOnly(false);
    setNewOnly(false);
    setRestockOnly(false);
    setSort(DEFAULT_SORT);
    setView("grid");
    if (priceBounds.max > 0) {
      const defaultBounds = { min: priceBounds.min, max: priceBounds.max };
      setPrice(defaultBounds);
      setLocalPrice(defaultBounds);
    }
  }

  const filtered = useMemo(() => {
    const s = String(debouncedQuery || "").trim().toLowerCase();
    const now = Date.now();
    const newCutoff = now - NEW_PRODUCT_DAYS * DAY_MS;
    const restockCutoff = now - RESTOCK_DAYS * DAY_MS;
    let list = (enriched || []).filter((item) => item?.is_active !== false);

    if (cats.length) {
      list = list.filter((item) => matchesCatalogLineFilters(item, cats));
    }
    if (inStockOnly) list = list.filter((item) => item._isAvailable);
    if (newOnly) list = list.filter((item) => Number(item._createdAtTs || 0) >= newCutoff);
    if (restockOnly) list = list.filter((item) => item._latestRestockTs >= restockCutoff);

    if (priceBounds.max > 0 && priceReady) {
      list = list.filter((item) => {
        const minPrice = Number(item._minPrice || 0);
        const maxPrice = Number(item._maxPrice || minPrice);
        if (!minPrice) return true;
        return minPrice <= price.max && maxPrice >= price.min;
      });
    }

    if (s) {
      list = list.filter((item) => {
        const name = String(item?.name || "").toLowerCase();
        const slug = String(item?.slug || "").replace(/-/g, " ").toLowerCase();
        const desc = String(item?.description || "").toLowerCase();
        const variants = (item?._vars || [])
          .map((variant) => `${variant?.name || ""} ${variant?.duration_label || ""}`.toLowerCase())
          .join(" ");
        return name.includes(s) || slug.includes(s) || desc.includes(s) || variants.includes(s);
      });
    }

    const byName = (a, b) => String(a?.name || "").localeCompare(String(b?.name || ""), "id");
    const byNameDesc = (a, b) => String(b?.name || "").localeCompare(String(a?.name || ""), "id");
    const byReco = (a, b) => (a?.sort_order || 0) - (b?.sort_order || 0);
    const byPopular = (a, b) => (b?._sold || 0) - (a?._sold || 0) || byReco(a, b);
    const byPriceAsc = (a, b) => (a?._minPrice || 0) - (b?._minPrice || 0) || byReco(a, b);
    const byPriceDesc = (a, b) => (b?._minPrice || 0) - (a?._minPrice || 0) || byReco(a, b);
    const byStockDesc = (a, b) => (b?._stock || 0) - (a?._stock || 0) || byReco(a, b);

    const sorted = list.slice();
    if (sort === "popular") sorted.sort(byPopular);
    else if (sort === "price_asc") sorted.sort(byPriceAsc);
    else if (sort === "price_desc") sorted.sort(byPriceDesc);
    else if (sort === "stock_desc") sorted.sort(byStockDesc);
    else if (sort === "name_desc") sorted.sort(byNameDesc);
    else if (sort === "reco") sorted.sort((a, b) => Number(b._isAvailable) - Number(a._isAvailable) || byReco(a, b));
    else sorted.sort(byName);
    return sorted;
  }, [cats, enriched, inStockOnly, newOnly, price.max, price.min, priceBounds.max, priceReady, debouncedQuery, restockOnly, sort]);

  // Render only enough batches to restore the selected card before first paint.
  useEffect(() => {
    if (isFiltering) setVisibleCount(CATALOG_BATCH);
  }, [isFiltering]);

  const visibleProducts = useMemo(
    () => filtered.slice(0, Math.min(visibleCount, filtered.length)),
    [filtered, visibleCount]
  );
  const hasMoreProducts = visibleProducts.length < filtered.length;
  const loadMoreProducts = useCallback(() => {
    setVisibleCount((n) => Math.min(filtered.length, n + CATALOG_BATCH));
  }, [filtered.length]);

  const catalogGridKey = loading ? "catalog-loading" : "catalog-grid";
  const showCatalogSkeleton = loading;
  const allowGridEntryAnimation = motionMode === "full" && !savedScroll && !loading;

  useLayoutEffect(() => {
    const saved = pendingScrollRef.current;
    if (!saved || loading) {
      if (!loading && !saved) commitViewTransition("/produk", { force: true });
      return;
    }
    if (!error && !priceReady && priceBounds.max > 0) return;
    if (error || !filtered.length) {
      pendingScrollRef.current = null;
      clearSavedScroll();
      commitViewTransition("/produk", { force: true });
      return;
    }
    const index = filtered.findIndex(item => item.slug === saved.slug);
    if (index >= visibleCount) {
      setVisibleCount(Math.ceil((index + 1) / CATALOG_BATCH) * CATALOG_BATCH);
      return;
    }
    pendingScrollRef.current = null;
    restoreCatalogScroll(saved);
    commitViewTransition("/produk", { force: true });
  }, [loading, error, filtered, visibleCount, priceReady, priceBounds.max]);

  const activeFiltersCount =
    (query ? 1 : 0) +
    (cats.length ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (newOnly ? 1 : 0) +
    (restockOnly ? 1 : 0) +
    (priceReady && (price.min !== priceBounds.min || price.max !== priceBounds.max) ? 1 : 0) +
    (sort !== DEFAULT_SORT ? 1 : 0);

  const skeletonCount = view === "list" ? 6 : 8;
  const insights = useMemo(() => buildStoreInsights({ products }), [products]);
  const catalogLineCounts = useMemo(
    () => countCatalogLines((products || []).filter((p) => p?.is_active !== false)),
    [products]
  );
  const quickFilters = useMemo(
    () =>
      STUDENT_INTENT_FILTERS.map((intent) => {
        const Icon = intent.icon;
        const isAll = intent.key === "all";
        const active = isAll
          ? cats.length === 0
          : cats.length === 1 && cats[0] === intent.key;
        return {
          key: intent.key,
          label: intent.label,
          Icon,
          active,
          onClick: () => {
            if (isAll) setCats([]);
            else setSoloCategory(intent.key);
          },
        };
      }),
    [cats]
  );

  const activeSummaryTags = useMemo(() => {
    const tags = [];
    const trimmedQuery = String(query || "").trim();

    if (trimmedQuery) {
      const queryPreview = trimmedQuery.length > 20 ? `${trimmedQuery.slice(0, 20).trimEnd()}…` : trimmedQuery;
      tags.push({ key: "query", label: `Cari: "${queryPreview}"`, onRemove: () => setQuery("") });
    }

    if (cats.length) {
      const categoryLabels = cats
        .map((key) => getCatalogFilterLabel(key))
        .filter(Boolean);
      if (categoryLabels.length <= 2) {
        tags.push({ key: "categories", label: `Kategori: ${categoryLabels.join(", ")}`, onRemove: () => setCats([]) });
      } else {
        tags.push({ key: "categories", label: `Kategori: ${categoryLabels.slice(0, 2).join(", ")} +${categoryLabels.length - 2}`, onRemove: () => setCats([]) });
      }
    }

    if (inStockOnly) tags.push({ key: "ready", label: "Stok tersedia", onRemove: () => setInStockOnly(false) });
    if (newOnly) tags.push({ key: "new", label: `Produk baru <= ${NEW_PRODUCT_DAYS} hari`, onRemove: () => setNewOnly(false) });
    if (restockOnly) tags.push({ key: "restock", label: `Stok bertambah · ${RESTOCK_DAYS} hari`, onRemove: () => setRestockOnly(false) });

    if (priceReady && priceBounds.max > 0 && (price.min !== priceBounds.min || price.max !== priceBounds.max)) {
      tags.push({
        key: "price",
        label: `Harga: ${formatCompactIDR(price.min)}-${formatCompactIDR(price.max)}`,
        onRemove: () => {
          const reset = { min: priceBounds.min, max: priceBounds.max };
          setPrice(reset);
          setLocalPrice(reset);
        },
      });
    }

    if (sort !== DEFAULT_SORT) {
      tags.push({ key: "sort", label: `Urut: ${SORT_LABELS[sort] || sort}`, onRemove: () => setSort(DEFAULT_SORT) });
    }

    if (view !== "grid") {
      tags.push({ key: "view", label: "Tampilan: List", onRemove: () => setView("grid") });
    }

    return tags;
  }, [
    cats,
    inStockOnly,
    newOnly,
    restockOnly,
    price.max,
    price.min,
    priceBounds.max,
    priceBounds.min,
    priceReady,
    query,
    sort,
    view,
  ]);

  const emptySuggestions = useMemo(() => {
    const chips = [];

    if (String(query || "").trim()) {
      chips.push({ key: "clear-search", label: "Hapus pencarian", onClick: () => setQuery("") });
    }
    if (inStockOnly) {
      chips.push({ key: "ready-off", label: "Tampilkan semua stok", onClick: () => setInStockOnly(false) });
    }
    if (cats.length) {
      chips.push({ key: "cats-clear", label: "Semua kategori", onClick: () => setCats([]) });
    }
    if (sort !== DEFAULT_SORT) {
      chips.push({ key: "sort-reset", label: "Urut default", onClick: () => setSort(DEFAULT_SORT) });
    }
    if (insights.topProduct?.name) {
      chips.push({
        key: "top-product",
        label: insights.topProduct.name,
        onClick: () => {
          setQuery(insights.topProduct.name);
          setSort("popular");
        },
      });
    }
    chips.push({ key: "app_premium", label: "App Premium", onClick: () => setSoloCategory("app_premium") });
    chips.push({ key: "academic", label: "Jasa Akademik", onClick: () => setSoloCategory("academic") });
    chips.push({ key: "reset-all", label: "Reset semua", onClick: resetFilters });
    return chips.slice(0, 5);
    // resetFilters / setSoloCategory are stable handlers; omit to avoid recomputing every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats.length, inStockOnly, insights.topProduct, query, sort]);

  return (
    <div onClickCapture={rememberCatalogScroll} className="page catalog-page">
      <section className="section catalog-hero">
        <div className="container">
          <CatalogHero>
            <div className="catalog-heroSearchRow">
              <div className="search-dropdown-anchor catalog-heroSearchWrap" ref={searchWrapRef}>
                <div className="hero-search-shell catalog-heroSearch">
                  <span className="hero-search-icon" aria-hidden="true">
                    <Search size={16} />
                  </span>
                  <input
                    ref={searchRef}
                    className="input hero-search-input"
                    value={query}
                    placeholder="Cari produk"
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSearchOpen(true);
                      setActiveSuggestionIndex(-1);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" && searchSuggestions.length > 0) {
                        e.preventDefault();
                        setSearchOpen(true);
                        setActiveSuggestionIndex((p) => (p >= searchSuggestions.length - 1 ? 0 : p + 1));
                        return;
                      }
                      if (e.key === "ArrowUp" && searchSuggestions.length > 0) {
                        e.preventDefault();
                        setSearchOpen(true);
                        setActiveSuggestionIndex((p) => (p <= 0 ? searchSuggestions.length - 1 : p - 1));
                        return;
                      }
                      if (e.key === "Enter") {
                        if (searchOpen && activeSuggestionIndex >= 0) {
                          const pick = searchSuggestions[activeSuggestionIndex];
                          if (pick) {
                            e.preventDefault();
                            applySearchTerm(pick);
                          }
                        } else if (query.trim()) {
                          e.preventDefault();
                          applySearchTerm(query);
                        }
                      }
                      if (e.key === "Tab" && searchOpen && activeSuggestionIndex >= 0) {
                        const pick = searchSuggestions[activeSuggestionIndex];
                        if (pick) {
                          e.preventDefault();
                          applySearchTerm(pick);
                        }
                      }
                      if (e.key === "Escape") {
                        setSearchOpen(false);
                        setActiveSuggestionIndex(-1);
                      }
                    }}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={searchOpen && searchSuggestions.length > 0}
                    aria-controls={searchOpen && searchSuggestions.length > 0 ? catalogListboxId : undefined}
                    aria-activedescendant={
                      activeSuggestionIndex >= 0
                        ? `${catalogListboxId}-option-${activeSuggestionIndex}`
                        : undefined
                    }
                    aria-label="Cari produk"
                  />
                  {query ? (
                    <button
                      className="hero-search-clear"
                      onClick={() => {
                        setQuery("");
                        setSearchOpen(false);
                        setActiveSuggestionIndex(-1);
                      }}
                      type="button"
                      aria-label="Hapus pencarian"
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
                {searchOpen && searchSuggestions.length > 0 ? (
                  <div
                    className="suggestions suggestions--animate catalog-searchSuggestions"
                    role="listbox"
                    id={catalogListboxId}
                  >
                    {!query.trim() ? (
                      <div className="catalog-searchHistoryHead">
                        <span className="catalog-searchHistoryLabel">Pencarian terakhir</span>
                        <button
                          type="button"
                          className="catalog-searchHistoryClear"
                          onClick={() => {
                            clearSearchHistory();
                            setSearchSuggestions([]);
                          }}
                        >
                          Hapus
                        </button>
                      </div>
                    ) : null}
                    {searchSuggestions.map((sug, idx) => (
                      <button
                        key={sug}
                        id={`${catalogListboxId}-option-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={idx === activeSuggestionIndex}
                        className={`suggestion-item${idx === activeSuggestionIndex ? " is-active" : ""}`}
                        style={{ "--suggest-i": idx }}
                        onMouseEnter={() => setActiveSuggestionIndex(idx)}
                        onClick={() => applySearchTerm(sug)}
                      >
                        <Search size={13} />
                        <span>{sug}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                className={`btn btn-ghost catalog-filterBtn catalog-heroFilterBtn${activeFiltersCount ? " active" : ""}`}
                onClick={openFilters}
                aria-label={activeFiltersCount ? `Filter, ${activeFiltersCount} aktif` : "Filter"}
              >
                <SlidersHorizontal size={16} />
                {activeFiltersCount ? (
                  <span className="catalog-filterBtnCount" key={activeFiltersCount}>
                    {activeFiltersCount}
                  </span>
                ) : null}
              </button>
            </div>
          </CatalogHero>
        </div>
      </section>

      <section className="section catalog-body" style={{ paddingTop: 0 }}>
        <div className="container catalog-layout">
          <CatalogFilterSidebar activeFiltersCount={activeFiltersCount} onReset={resetFilters}>
            <FilterPanel
              idPrefix="catalog-side"
              variant="sidebar"
              showCategories={false}
              showSort={false}
              showViewToggle={false}
              showReset={false}
              cats={cats}
              toggleCat={toggleCat}
              inStockOnly={inStockOnly}
              setInStockOnly={setInStockOnly}
              newOnly={newOnly}
              setNewOnly={setNewOnly}
              restockAvailable={restockAvailable}
              restockOnly={restockOnly}
              setRestockOnly={setRestockOnly}
              priceBounds={priceBounds}
              price={localPrice}
              setPrice={setLocalPrice}
              sort={sort}
              setSort={setSort}
              view={view}
              setView={setView}
              onReset={resetFilters}
              categoryCounts={catalogLineCounts}
            />
          </CatalogFilterSidebar>

          <div className="catalog-content">
            <div className="catalog-quickFilters catalog-intentRail" role="group" aria-label="Kategori cepat">
              {quickFilters.map((item) => {
                const Icon = item.Icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`catalog-quickChip catalog-intentChip${item.active ? " active" : ""}`}
                    onClick={item.onClick}
                    aria-pressed={item.active}
                  >
                    {Icon ? <Icon size={15} strokeWidth={2.2} aria-hidden="true" /> : null}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {!query && !cats.length && !inStockOnly && !newOnly && !restockOnly ? <FlashSaleBanner products={products} compact initialSales={initial.flashSales} /> : null}

            <div className="catalog-contentBar">
              <div className={`catalog-contentMeta${isFiltering ? " is-filtering" : ""}`}>
                <strong>
                  {loading ? (
                    "…"
                  ) : (
                    filtered.length.toLocaleString("id-ID")
                  )}
                </strong>
                <span>produk</span>
                {activeFiltersCount ? (
                  <em>{activeFiltersCount} filter aktif</em>
                ) : null}
              </div>

              <div className="catalog-contentActions">
                <CatalogSort value={sort} onChange={setSort} />
                <div className="catalog-contentViewSwitch" data-view={view} aria-label="Tampilan katalog">
                  <span className="catalog-viewPill" aria-hidden="true" />
                <button
                  type="button"
                  className={`catalog-viewBtn ${view === "grid" ? "active" : ""}`}
                  onClick={() => setView("grid")}
                  aria-label="Grid"
                  aria-pressed={view === "grid"}
                >
                  <Grid2x2 size={15} />
                </button>
                <button
                  type="button"
                  className={`catalog-viewBtn ${view === "list" ? "active" : ""}`}
                  onClick={() => setView("list")}
                  aria-label="List"
                  aria-pressed={view === "list"}
                >
                  <List size={15} />
                </button>
                </div>
              </div>
            </div>

            {activeSummaryTags.length ? (
              <div className="catalog-activeState" aria-label="Ringkasan filter aktif">
                {activeSummaryTags.map((tag) => (
                  <button key={tag.key} type="button" className="catalog-activeTag" onClick={tag.onRemove}>
                    <span>{tag.label}</span>
                    <X size={13} aria-hidden="true" />
                    <span className="sr-only">Hapus filter {tag.label}</span>
                  </button>
                ))}
                {activeFiltersCount ? (
                  <button type="button" className="catalog-activeReset" onClick={resetFilters}>
                    Reset
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="catalog-gridWrap">
            <div
              className={`catalog-grid ${view === "list" ? "list" : "grid"}${allowGridEntryAnimation ? " catalog-grid--animate" : ""}${isFiltering ? " is-filtering" : ""}${viewMorph ? " is-view-morph" : ""}`}
              role="list"
              key={catalogGridKey}
            >
              {showCatalogSkeleton ? (
                Array.from({ length: skeletonCount }).map((_, idx) => (
                  <CatalogCardSkeleton key={idx} view={view} />
                ))
              ) : error ? (
                <div className="card pad catalog-emptyResult" style={{ gridColumn: "1 / -1" }}>
                  <EmptyState
                    mascot="imzaqi_mascot_sad"
                    icon="!"
                    title="Produk belum bisa dimuat"
                    description={error}
                    primaryAction={{ label: "Coba ulang", onClick: () => window.location.reload() }}
                    suggestions={[
                      { key: "back", label: "Balik ke Beranda", onClick: () => navigate("/") },
                    ]}
                  />
                </div>
              ) : filtered.length === 0 ? (
                <div className="card pad catalog-emptyResult" style={{ gridColumn: "1 / -1" }}>
                  <EmptyState
                    mascot="imzaqi_mascot_sad"
                    icon={<PackageSearch size={32} strokeWidth={2} />}
                    title="Produk belum ditemukan"
                    description={
                      query
                        ? `Tidak ada hasil untuk "${query}". Coba nama produk lain atau hapus filter.`
                        : inStockOnly
                          ? "Belum ada produk tersedia dengan filter ini. Coba lihat semua stok."
                          : "Coba ubah pilihan atau hapus filter untuk melihat produk lainnya."
                    }
                    suggestions={emptySuggestions}
                    primaryAction={{ label: "Reset filter", onClick: resetFilters }}
                  />
                </div>
              ) : (
                <>
                  {visibleProducts.map((product, idx) => (
                    <ProductCardMemo
                      key={product.id}
                      product={product}
                      view={view}
                      location={location}
                      navigate={navigate}
                      revealIndex={idx}
                    />
                  ))}
                  {hasMoreProducts ? (
                    <div className="catalog-loadMore">
                      <button type="button" className="btn btn-ghost" onClick={loadMoreProducts}>
                        Muat lagi ({filtered.length - visibleProducts.length} tersisa)
                      </button>
                    </div>
                  ) : filtered.length > CATALOG_BATCH ? (
                    <div className="catalog-loadMore text-muted text-center" style={{ padding: "16px 0", fontSize: "13px" }}>
                      <span>Semua produk aktif sudah ditampilkan ({filtered.length} produk)</span>
                    </div>
                  ) : null}
                </>
              )}
            </div>
            </div>
          </div>
        </div>
      </section>

      {filtersSheetMounted && typeof document !== "undefined"
        ? createPortal(
            <div
              className={`catalog-sheetBackdrop${filtersSheetVisible ? " is-open" : ""}`}
              onMouseDown={closeFilters}
              role="presentation"
            >
              <div
                ref={sheetRef}
                className={`catalog-sheet${filtersSheetVisible ? " is-open" : ""}`}
                onMouseDown={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label="Filter produk"
              >
                <div className="catalog-sheetHandle" aria-hidden="true" {...filterSheetSwipe} />
                <div className="catalog-sheetHead" {...filterSheetSwipe}>
                  <div className="catalog-sheetHeadCopy">
                    <div className="catalog-sheetTitle">Filter produk</div>
                    <div className="catalog-sheetSub">
                      {activeFiltersCount
                        ? `${activeFiltersCount} filter aktif`
                        : "Pilih kategori, stok, dan harga"}
                    </div>
                  </div>
                  <button className="catalog-sheetClose" type="button" onClick={closeFilters} aria-label="Tutup">
                    <X size={18} />
                  </button>
                </div>

                <div className="catalog-sheetBody">
                  <FilterPanel
                    idPrefix="catalog-sheet"
                    variant="sheet"
                    showViewToggle={true}
                    showReset={false}
                    cats={cats}
                    toggleCat={toggleCat}
                    inStockOnly={inStockOnly}
                    setInStockOnly={setInStockOnly}
                    newOnly={newOnly}
                    setNewOnly={setNewOnly}
                    restockAvailable={restockAvailable}
                    restockOnly={restockOnly}
                    setRestockOnly={setRestockOnly}
                    priceBounds={priceBounds}
                    price={localPrice}
                    setPrice={setLocalPrice}
                    sort={sort}
                    setSort={setSort}
                    view={view}
                    setView={setView}
                    onReset={resetFilters}
                    categoryCounts={catalogLineCounts}
                  />
                </div>

                <div className="catalog-sheetFoot">
                  <button type="button" className="btn btn-ghost catalog-sheetReset" onClick={resetFilters}>
                    Reset
                  </button>
                  <button type="button" className="btn catalog-sheetApply" onClick={closeFilters}>
                    {loading ? "Memuat…" : `Lihat ${filtered.length} produk`}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

    </div>
  );
}

const ProductCardMemo = memo(function ProductCard({ product, view, location, navigate, revealIndex = 0 }) {
  const isAvailable = product._isAvailable ?? true;
  const hasExplicitStock = product._hasExplicitStock ?? false;
  const stock = Number(product._stock || 0);
  const stockState = !isAvailable ? "out" : hasExplicitStock ? classifyStock(stock) : "ok";
  const displayPrice = product._minPrice ? formatIDR(product._minPrice) : "-";
  const summaryCopy = formatCatalogPlanSummary(product._vars);
  const category = resolveProductCategory(product);
  const CategoryIcon = category.icon;

  return (
    <Link
      to={`/produk/${product.slug}`}
      state={{ fromCatalog: true, catalogSearch: location.search, productPreview: product }}
      id={`catalog-card-${product.slug}`}
      data-catalog-slug={product.slug}
      data-category={category.key}
      className={`catalog-card catalog-cardV2 ${view === "list" ? "list" : "grid"}${stockState === "out" ? " is-unavailable" : ""}`}
      role="listitem"
      aria-label={`Buka detail ${product.name}`}
      style={{ "--reveal-i": revealIndex }}
      onPointerDown={() => prefetchRoute(`/produk/${product.slug}`)}
      onMouseEnter={() => prefetchRoute(`/produk/${product.slug}`)}
      onClick={(e) => {
        handleViewTransitionLinkClick(e, navigate, `/produk/${product.slug}`, {
          slug: product.slug,
          state: { fromCatalog: true, catalogSearch: location.search, productPreview: product },
          cardSelector: ":self",
          iconSelector: view === "list" ? ".catalog-cardIcon" : ".catalog-cardIcon img, .catalog-cardIcon span",
          titleSelector: ".catalog-cardTitle",
          priceSelector: ".catalog-cardPriceValue",
        });
      }}
    >
      <div className="catalog-cardTop">
        <div className="catalog-cardBrand">
          <div
            className="catalog-cardIcon"
            data-brand-icon={getProductIconTone(product) || undefined}
          >
            {product.icon_url ? (
              <img
                src={product.icon_url}
                alt=""
                loading="lazy"
                decoding="async"
                width="48"
                height="48"
                style={{ aspectRatio: "1 / 1", objectFit: "cover" }}
              />
            ) : (
              <span>{String(product?.name || "P").slice(0, 1).toUpperCase()}</span>
            )}
          </div>

          <CategoryIcon className="phone-categoryIcon" size={17} aria-hidden="true" />
          <div className="catalog-cardCopy">
            <div
              className="catalog-cardTitle"
              title={product.name}
            >
              {product.name}
            </div>
            {summaryCopy && <div className="catalog-cardSummary" title={summaryCopy}>{summaryCopy}</div>}
          </div>
        </div>

          <div className="catalog-cardPriceWrap">
          <div className="catalog-cardPrice">
            <span className="catalog-cardPriceLabel">Mulai</span>{" "}
            <span className="catalog-cardPriceValue">{displayPrice}</span>
          </div>
        </div>
      </div>

      <div className="catalog-cardBottomRow">
        <div className="catalog-cardSignals">
          {stockState === "out" ? (
            <span className="catalog-status soldout">
              <CircleAlert size={13} />
              <span>Stok habis</span>
            </span>
          ) : stockState === "low" ? (
            <span className="catalog-status warn">
              <CircleAlert size={13} />
              <span>Stok menipis</span>
            </span>
          ) : (
            <span className="catalog-status ok">
              <PackageCheck size={13} />
              <span>Tersedia</span>
            </span>
          )}
        </div>

        <span className="phone-availability">
          {isAvailable ? `${product._readyCount} paket tersedia` : "Stok habis"}
          <ArrowRight size={16} aria-hidden="true" />
        </span>
        <div className="catalog-cardMeta">
          <span>
            <Layers3 size={12} aria-hidden="true" />
            <span>{product._vars?.length || 0} paket</span>
          </span>
        </div>
      </div>

      <div className="catalog-cardFoot">
        <span>{stockState === "out" ? "Lihat detail" : "Pilih paket"}</span>
        <ArrowRight size={15} />
      </div>
    </Link>
  );
});
