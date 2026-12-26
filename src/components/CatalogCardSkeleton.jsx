import React from "react";

export default function CatalogCardSkeleton({ view = "grid" }) {
  const isList = view === "list";

  if (isList) {
    return (
      <div
        className="catalog-cardSkeleton catalog-cardSkeletonV2 list"
        role="listitem"
        aria-hidden="true"
      >
        <div className="catalog-cardSkeletonListTop">
          <div className="catalog-cardSkeletonBrand">
            <div className="catalog-cardSkeletonIcon catalog-skelPulse" />
            <div className="catalog-cardSkeletonCopy">
              <div className="catalog-cardSkeletonLine is-title catalog-skelPulse" />
              <div className="catalog-cardSkeletonLine is-sub catalog-skelPulse" />
            </div>
          </div>
          <div className="catalog-cardSkeletonPriceRow">
            <span className="catalog-cardSkeletonPriceLabel catalog-skelPulse" />
            <span className="catalog-cardSkeletonPrice catalog-skelPulse" />
          </div>
        </div>
        <div className="catalog-cardSkeletonListFoot">
          <span className="catalog-cardSkeletonStatus catalog-skelPulse" />
          <span className="catalog-cardSkeletonCount catalog-skelPulse" />
        </div>
      </div>
    );
  }

  return (
    <div
      className="catalog-cardSkeleton catalog-cardSkeletonV2 grid"
      role="listitem"
      aria-hidden="true"
    >
      <div className="catalog-cardSkeletonBanner">
        <div className="catalog-cardSkeletonLogo catalog-skelPulse" />
        <span className="catalog-cardSkeletonCatDot catalog-skelPulse" />
      </div>
      <div className="catalog-cardSkeletonLine is-title catalog-skelPulse" />
      <div className="catalog-cardSkeletonPriceStack">
        <span className="catalog-cardSkeletonPriceLabel catalog-skelPulse" />
        <span className="catalog-cardSkeletonPrice catalog-skelPulse" />
      </div>
      <div className="catalog-cardSkeletonAvail">
        <span className="catalog-cardSkeletonAvailText catalog-skelPulse" />
        <span className="catalog-cardSkeletonArrow catalog-skelPulse" />
      </div>
    </div>
  );
}
