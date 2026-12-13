import { useLayoutEffect } from "react";

const REVEAL_SELECTOR = ":is(.reveal, .reveal-left, .reveal-scale, .reveal-blur):not(.is-visible)";
const UTILITY_SELECTOR = ".status-shell, .faq-shell .reveal, .catalog-hero, .page > .reveal";

export function useRevealOnScroll(dependency) {
  useLayoutEffect(() => {
    const immediate = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      navigator.connection?.saveData || navigator.deviceMemory <= 2 ||
      typeof IntersectionObserver === "undefined";
    const io = immediate ? null : new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("is-visible");
        io.unobserve(target);
      }
    }, { rootMargin: "0px 0px 12% 0px" });

    // Read geometry in one pass before writing classes. Subsequent mutations
    // only need to inspect the newly inserted subtrees.
    function register(elements) {
      const visible = [];
      for (const element of elements) {
        if (io) {
          const rect = element.getBoundingClientRect();
          const limit = window.innerHeight * (element.matches(UTILITY_SELECTOR) ? 1 : 0.88);
          if (rect.top >= limit || rect.bottom <= 0) {
            io.observe(element);
            continue;
          }
        }
        visible.push(element);
      }
      visible.forEach(element => element.classList.add("is-visible"));
    }

    register(document.querySelectorAll(REVEAL_SELECTOR));
    document.documentElement.classList.add("js-ready");
    const observer = new MutationObserver(records => {
      const added = new Set();
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1 || !node.isConnected) continue;
          if (node.matches(REVEAL_SELECTOR)) added.add(node);
          node.querySelectorAll(REVEAL_SELECTOR).forEach(el => added.add(el));
        }
      }
      if (added.size) register(added);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      io?.disconnect();
      observer.disconnect();
    };
  }, [dependency]);
}
