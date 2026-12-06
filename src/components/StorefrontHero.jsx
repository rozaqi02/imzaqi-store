import React from "react";
import { Search } from "lucide-react";

export function CatalogHero({
  onSearch,
  children,
  search,
}) {
  return (
    <header className="store-hero store-hero--catalog">
      <div className="store-heroCopy">
        <h1>Katalog Produk</h1>
        <p>Aplikasi premium dan layanan akademik siap pakai.</p>
      </div>
      <div className="store-heroActions store-heroActions--search">
        {search || children || (
          <button className="hx-btn-primary" type="button" onClick={onSearch}>
            <Search size={15} aria-hidden="true" /> Cari paketmu
          </button>
        )}
      </div>
    </header>
  );
}

export function StatusHero({ history = false, hasOrder = false }) {
  return (
    <header className={`store-hero store-hero--status${hasOrder ? " store-hero--hasOrder" : ""}`}>
      <div className="store-heroCopy">
        <h1>{history ? "Riwayat Pesanan" : "Cek Pesananmu"}</h1>
      </div>
    </header>
  );
}
