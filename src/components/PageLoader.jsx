import StoreLogo from "./StoreLogo";

export default function PageLoader({ label = "Memuat halaman" }) {
  return (
    <div className="page-loader" aria-label={label} role="status">
      <div className="page-loader-inner">
        <StoreLogo className="page-loader-logo" width="76" height="56" />
        <div className="page-loader-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="page-loader-quote">{label}…</p>
      </div>
    </div>
  );
}
