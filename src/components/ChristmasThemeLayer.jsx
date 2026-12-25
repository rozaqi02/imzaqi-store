import React, { useEffect, useState } from "react";
import { fetchSettings } from "../lib/api";
import { normalizePromotion } from "../lib/storefrontPromotions";

export const CHRISTMAS_THEME_EVENT = "imzaqi:christmas-theme-updated";

const FLAKES = [
  { left: "4%", size: 5, duration: "13s", delay: "-1s", drift: "18px", opacity: 0.72 },
  { left: "10%", size: 3.5, duration: "17s", delay: "-6s", drift: "-14px", opacity: 0.52 },
  { left: "16%", size: 6, duration: "15s", delay: "-3s", drift: "22px", opacity: 0.65 },
  { left: "23%", size: 4, duration: "19s", delay: "-11s", drift: "-16px", opacity: 0.48 },
  { left: "30%", size: 5.5, duration: "14s", delay: "-4s", drift: "14px", opacity: 0.7 },
  { left: "37%", size: 3, duration: "21s", delay: "-8s", drift: "-20px", opacity: 0.45 },
  { left: "44%", size: 6.5, duration: "16s", delay: "-2s", drift: "24px", opacity: 0.62 },
  { left: "51%", size: 4, duration: "18s", delay: "-13s", drift: "-12px", opacity: 0.55 },
  { left: "58%", size: 5, duration: "12.5s", delay: "-5s", drift: "16px", opacity: 0.68 },
  { left: "64%", size: 3.5, duration: "20s", delay: "-9s", drift: "-18px", opacity: 0.5 },
  { left: "71%", size: 6, duration: "14.5s", delay: "-12s", drift: "20px", opacity: 0.66 },
  { left: "77%", size: 4.5, duration: "16.5s", delay: "-7s", drift: "-15px", opacity: 0.58 },
  { left: "84%", size: 5, duration: "13.5s", delay: "-10s", drift: "19px", opacity: 0.7 },
  { left: "90%", size: 3.5, duration: "18.5s", delay: "-3.5s", drift: "-14px", opacity: 0.5 },
  { left: "95%", size: 5.5, duration: "15.5s", delay: "-14s", drift: "-18px", opacity: 0.64 },
  { left: "26%", size: 3.5, duration: "22s", delay: "-15s", drift: "12px", opacity: 0.44 },
  { left: "48%", size: 4.5, duration: "17.5s", delay: "-16s", drift: "-16px", opacity: 0.56 },
  { left: "81%", size: 3, duration: "21.5s", delay: "-6.5s", drift: "15px", opacity: 0.46 },
];

export default function ChristmasThemeLayer() {
  const [config, setConfig] = useState({ enabled: false, snowfall: true });

  useEffect(() => {
    let alive = true;
    fetchSettings({ useCache: true })
      .then((settings) => {
        if (!alive) return;
        setConfig(normalizePromotion("christmas_theme", settings?.christmas_theme));
      })
      .catch(() => {});

    const handleUpdate = (event) => {
      if (!alive) return;
      setConfig(normalizePromotion("christmas_theme", event?.detail));
    };

    window.addEventListener(CHRISTMAS_THEME_EVENT, handleUpdate);
    return () => {
      alive = false;
      window.removeEventListener(CHRISTMAS_THEME_EVENT, handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const root = document.documentElement;
    if (config.enabled) {
      root.dataset.season = "christmas";
    } else {
      delete root.dataset.season;
    }
    return () => {
      delete root.dataset.season;
    };
  }, [config.enabled]);

  if (!config.enabled || !config.snowfall) return null;

  return (
    <div className="christmas-snow" aria-hidden="true">
      {FLAKES.map((flake, index) => (
        <span
          key={index}
          className="christmas-flake"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            opacity: flake.opacity,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            "--snow-drift": flake.drift,
          }}
        />
      ))}
    </div>
  );
}
