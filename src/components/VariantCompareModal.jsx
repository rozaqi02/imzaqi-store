import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Clock3,
  Flame,
  Info,
  Mail,
  ShieldCheck,
  X,
} from "lucide-react";
import { formatGuaranteeLabel, formatIDR, isKnownOutOfStock, packDisplayName } from "../lib/format";
import { useMediaQuery } from "../hooks/useIsMobile";
import { useDialogA11y } from "../hooks/useDialogA11y";

function classifyType(name, variant) {
  const custom = String(variant?.account_type || variant?.type || "").trim();
  if (custom && custom.toLowerCase() !== "lainnya") return custom;
  const n = String(name || "").toLowerCase();
  if (/\b(sharing|share)\b/.test(n)) return "Sharing";
  if (/\b(family|keluarga)\b/.test(n)) return "Family";
  if (/\b(private|privat)\b/.test(n)) return "Private";
  if (/\b(invite|undangan)\b/.test(n)) return "Invite Email";
  if (/\b(edu|education|pendidikan)\b/.test(n)) return "Edu";
  if (/\bstudent\b/.test(n)) return "Student";
  if (/\bbasic\b/.test(n)) return "Basic";
  return "";
}

function getEffectivePrice(variant, flashSaleMap) {
  const flash = flashSaleMap?.get(variant.id);
  const base = Number(variant.price_idr || 0);
  if (flash && flash > 0) return Math.round(base * (1 - flash / 100));
  return base;
}

function stockTone(stock) {
  if (stock == null || stock === "" || !Number.isFinite(Number(stock))) return "mid";
  const safe = Number(stock);
  if (safe <= 0) return "out";
  if (safe <= 5) return "low";
  if (safe <= 20) return "mid";
  return "ok";
}

function stockLabel(stock) {
  if (stock == null || stock === "" || !Number.isFinite(Number(stock))) return "Tersedia";
  const safe = Number(stock);
  if (safe <= 0) return "Habis";
  return String(safe);
}

function normalizeGuarantee(text) {
  return formatGuaranteeLabel(text) || "Belum dicantumkan";
}

function normalizeDuration(text) {
  const value = String(text || "-").trim();
  if (!value || value === "-") return "-";
  return value.toLowerCase().startsWith("durasi") ? value : value;
}

const ROWS = [
  { key: "price", label: "Harga" },
  { key: "type", label: "Tipe" },
  { key: "duration", label: "Durasi", icon: Clock3 },
  { key: "stock", label: "Stok" },
  { key: "guarantee", label: "Garansi", icon: ShieldCheck },
  { key: "email", label: "Butuh Email", icon: Mail },
];

export default function VariantCompareModal({
  open,
  variants,
  flashSaleMap,
  onSelect,
  onClose,
}) {
  const dialogRef = useRef(null);
  const compact = useMediaQuery("(max-width: 680px)");
  const [pair, setPair] = useState([0, 1]);

  useDialogA11y({
    open,
    containerRef: dialogRef,
    onClose,
    initialFocusSelector: ".vcm-close",
  });

  useEffect(() => {
    if (!open) return undefined;
    setPair([0, 1]);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const enriched = useMemo(() => {
    if (!variants?.length) return { items: [], bestPriceId: null, hasDiff: {}, showEmailRow: false, showTypeRow: false };

    const items = variants.map((variant) => {
      const flash = flashSaleMap?.get(variant.id) || 0;
      const price = getEffectivePrice(variant, flashSaleMap);
      return {
        variant,
        flash,
        price,
        type: classifyType(variant.name, variant),
        duration: normalizeDuration(variant.duration_label),
        guarantee: normalizeGuarantee(variant.guarantee_text),
        stock: variant.stock == null || variant.stock === "" ? null : Number(variant.stock),
        requiresEmail: Boolean(variant.requires_buyer_email),
      };
    });

    const inStock = items.filter((item) => !isKnownOutOfStock(item.variant));
    const pricePool = inStock.length ? inStock : items;
    const minPrice = Math.min(...pricePool.map((item) => item.price));
    const bestPriceId = pricePool.find((item) => item.price === minPrice)?.variant.id ?? null;

    const hasDiff = {
      price: new Set(items.map((item) => item.price)).size > 1,
      type: new Set(items.map((item) => item.type)).size > 1,
      duration: new Set(items.map((item) => item.duration)).size > 1,
      stock: new Set(items.map((item) => item.stock)).size > 1,
      guarantee: new Set(items.map((item) => item.guarantee)).size > 1,
      email: new Set(items.map((item) => item.requiresEmail)).size > 1,
    };

    const showTypeRow = items.some((item) => Boolean(item.type));
    const showEmailRow = hasDiff.email || items.some((item) => item.requiresEmail);

    return { items, bestPriceId, hasDiff, showEmailRow, showTypeRow };
  }, [variants, flashSaleMap]);

  if (!open || !variants?.length) return null;

  const { items, bestPriceId, hasDiff, showEmailRow, showTypeRow } = enriched;
  const compared = pair.map(i => items[i]).filter(Boolean);
  const showScrollHint = variants.length > 2;
  const selectButton = ({ variant }) => (
    <button type="button" className="compare-select" onClick={() => onSelect(variant.id)}
      aria-label={`Lihat paket ${packDisplayName(variant, variants)} ${variant.duration_label || ""}`}>
      Lihat paket
    </button>
  );
  const visibleRows = ROWS.filter((row) => {
    if (row.key === "email") return showEmailRow;
    if (row.key === "type") return showTypeRow;
    return true;
  });

  const renderCell = (rowKey, item) => {
    const { variant, flash, price, type, duration, guarantee, stock, requiresEmail } = item;
    const isBest = bestPriceId === variant.id && !isKnownOutOfStock(variant);

    switch (rowKey) {
      case "price":
        return (
          <div className="vcm-priceCell">
            <strong className={isBest ? "is-best" : ""}>{formatIDR(price)}</strong>
            {flash > 0 ? (
              <>
                <span className="vcm-original">{formatIDR(variant.price_idr)}</span>
                <span className="vcm-chip vcm-chip--flash">
                  <Flame size={10} aria-hidden="true" />
                  -{flash}%
                </span>
              </>
            ) : null}
          </div>
        );
      case "type":
        return type ? <span className="vcm-typeBadge">{type}</span> : <span className="vcm-muted">-</span>;
      case "duration":
        return (
          <span className="vcm-inlineValue">
            <Clock3 size={12} aria-hidden="true" />
            {duration}
          </span>
        );
      case "stock":
        return <span className={`vcm-stock ${stockTone(stock)}`}>{stockLabel(stock)}</span>;
      case "guarantee":
        return <span className="vcm-inlineValue">{guarantee}</span>;
      case "email":
        return requiresEmail ? (
          <span className="vcm-inlineValue">
            <Mail size={12} aria-hidden="true" />
            Wajib
          </span>
        ) : (
          <span className="vcm-muted">-</span>
        );
      default:
        return null;
    }
  };

  return createPortal(
    <div className="modal-backdrop vcm-backdrop" onMouseDown={() => onClose?.()} role="presentation">
      <div
        ref={dialogRef}
        className="vcm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vcm-title"
        aria-describedby="vcm-desc"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="vcm-head">
          <div className="vcm-headText">
            <p className="vcm-label">Paket</p>
            <h2 id="vcm-title" className="vcm-title">Bandingkan</h2>
            <p id="vcm-desc" className="vcm-subtitle">Harga, durasi, stok, dan garansi.</p>
          </div>
          <button
            className="vcm-close"
            type="button"
            onClick={() => onClose?.()}
            aria-label="Tutup perbandingan"
          >
            <X size={16} strokeWidth={2.4} />
          </button>
        </div>

        <div className="vcm-body">
          {compact ? (
            <div className="compare-pair">
              <div className="compare-row">
                {compared.map(({ variant }, col) => (
                  <label className="compare-choice" key={col}>
                    <span aria-hidden="true">Paket {pair[col] + 1} ▾</span>
                    <select aria-label={`Pilihan paket ${col + 1}`} value={pair[col]}
                      onChange={e => setPair(pair.map((n, i) => i === col ? Number(e.target.value) : n))}>
                      {items.map(({ variant: option, duration }, index) => (
                        <option key={option.id} value={index} disabled={index === pair[1 - col]}>
                          {index + 1}. {packDisplayName(option, variants)} · {duration}
                        </option>
                      ))}
                    </select>
                    <strong>{packDisplayName(variant, variants)}</strong>
                  </label>
                ))}
              </div>
              {visibleRows.map(row => (
                <div key={row.key} className="compare-field">
                  <div>{row.label}</div>
                  <div className="compare-row">
                    {compared.map(item => <div key={item.variant.id}>{renderCell(row.key, item)}</div>)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
          <div className="vcm-tableWrap">
            <table className="vcm-table">
              <thead>
                <tr>
                  <th className="vcm-labelCol" scope="col">Detail</th>
                  {items.map((item) => {
                    const isBest = bestPriceId === item.variant.id && !isKnownOutOfStock(item.variant);
                    return (
                      <th
                        key={item.variant.id}
                        className={[
                          "vcm-valCol",
                          isBest ? "is-best" : "",
                          isKnownOutOfStock(item.variant) ? "is-out" : "",
                        ].filter(Boolean).join(" ")}
                        scope="col"
                      >
                        <span className="vcm-colName">{packDisplayName(item.variant, variants)}</span>
                        <span className="vcm-colMeta">{item.duration}</span>
                        {isBest ? (
                          <span className="vcm-chip vcm-chip--best">Termurah</span>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.key} className={hasDiff[row.key] ? "is-diff" : ""}>
                    <th className="vcm-labelCol" scope="row">
                      {row.icon ? <row.icon size={12} aria-hidden="true" /> : null}
                      {row.label}
                    </th>
                    {items.map((item) => (
                      <td key={`${row.key}-${item.variant.id}`} className="vcm-valCol">
                        {renderCell(row.key, item)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="vcm-labelCol">Pilihan</th>
                  {items.map(item => <td key={item.variant.id}>{selectButton(item)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          )}
        </div>

        {compact ? (
          <div className="compare-row compare-actions">
            {compared.map(item => <div key={item.variant.id}>{selectButton(item)}</div>)}
          </div>
        ) : (
        <div className="vcm-foot">
          {showScrollHint ? (
            <div className="vcm-hint">
              <Info size={13} aria-hidden="true" />
              <span>Geser ke samping untuk lihat semua varian</span>
            </div>
          ) : (
            <div className="vcm-hint vcm-hint--muted">
              <Info size={13} aria-hidden="true" />
              <span>Baris yang disorot = nilai berbeda antar paket</span>
            </div>
          )}
          <button className="btn btn-sm vcm-dismissBtn" type="button" onClick={() => onClose?.()}>
            Tutup
          </button>
        </div>
        )}
      </div>
    </div>,
    document.body
  );
}
