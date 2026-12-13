import { useState } from "react";

const sources = ["/icon.png", "/imzaqistore_logo.png"];

export default function StoreLogo({ alt = "imzaqi.store", ...props }) {
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);

  if (!sources[index]) {
    return alt ? <span className="store-logo-text">{alt}</span> : null;
  }

  return (
    <img
      {...props}
      key={index}
      src={sources[index]}
      alt={alt}
      style={{ visibility: ready ? "visible" : "hidden" }}
      onLoad={() => setReady(true)}
      onError={() => {
        setReady(false);
        setIndex(index + 1);
      }}
    />
  );
}
