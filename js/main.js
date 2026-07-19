/* =========================================================
   アールイー R.E. — interactions & motion
   ========================================================= */
(function () {
  "use strict";

  var doc = document;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- footer year ---------- */
  var yearEl = doc.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ---------- loader ---------- */
  var loader = doc.getElementById("loader");
  window.addEventListener("load", function () {
    if (!loader) return;
    setTimeout(function () { loader.classList.add("is-done"); }, 450);
  });
  // safety: never trap the user behind the loader
  setTimeout(function () { if (loader) loader.classList.add("is-done"); }, 3500);

  /* ---------- lazy images with graceful fallback ---------- */
  // Each .ph__img / hero__img has data-src. We load it, fade in on success,
  // and on error simply leave the styled gradient placeholder visible.
  function loadImage(el) {
    var src = el.getAttribute("data-src");
    if (!src) return;

    if (el.tagName === "IMG") {
      el.onload = function () { el.classList.add("is-loaded"); };
      el.onerror = function () { el.removeAttribute("src"); }; // keep gradient
      el.src = src;
    } else {
      // background-image element (hero)
      var probe = new Image();
      probe.onload = function () {
        el.style.backgroundImage =
          "linear-gradient(160deg, rgba(12,9,6,.15), rgba(8,6,4,.35)), url('" + src + "')";
        el.classList.add("is-in");
      };
      probe.onerror = function () { el.classList.add("is-in"); }; // reveal gradient anyway
      probe.src = src;
    }
    el.removeAttribute("data-src");
  }

  var lazyEls = [].slice.call(doc.querySelectorAll("[data-src]"));

  if ("IntersectionObserver" in window) {
    var imgObserver = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          loadImage(entry.target);
          obs.unobserve(entry.target);
        }
      });
    }, { rootMargin: "300px 0px" });
    lazyEls.forEach(function (el) { imgObserver.observe(el); });
  } else {
    lazyEls.forEach(loadImage);
  }

  /* ---------- reveal on scroll ---------- */
  var revealEls = [].slice.call(doc.querySelectorAll("[data-reveal]"));
  if ("IntersectionObserver" in window && !reduceMotion) {
    var revObserver = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var el = entry.target;
          var delay = parseInt(el.getAttribute("data-delay") || "0", 10);
          setTimeout(function () { el.classList.add("is-in"); }, delay);
          obs.unobserve(el);
        }
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -8% 0px" });
    revealEls.forEach(function (el) { revObserver.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- sticky header ---------- */
  var header = doc.getElementById("header");
  var totop = doc.getElementById("totop");
  function onScroll() {
    var y = window.pageYOffset || doc.documentElement.scrollTop;
    if (header) header.classList.toggle("is-stuck", y > 40);
    if (totop) totop.classList.toggle("is-show", y > 600);
    if (!reduceMotion) applyParallax(y);
  }

  /* ---------- parallax ---------- */
  var parallaxEls = [].slice.call(doc.querySelectorAll("[data-parallax]"));
  function applyParallax(y) {
    for (var i = 0; i < parallaxEls.length; i++) {
      var el = parallaxEls[i];
      var speed = parseFloat(el.getAttribute("data-parallax")) || 0;
      var rect = el.getBoundingClientRect();
      var offset = (rect.top + rect.height / 2 - window.innerHeight / 2) * -speed;
      el.style.transform = "translate3d(0," + offset.toFixed(1) + "px,0)";
    }
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (!ticking) {
      window.requestAnimationFrame(function () { onScroll(); ticking = false; });
      ticking = true;
    }
  }, { passive: true });
  onScroll();

  /* ---------- mobile nav ---------- */
  var burger = doc.getElementById("burger");
  var nav = doc.getElementById("nav");
  function closeNav() {
    if (!nav || !burger) return;
    nav.classList.remove("is-open");
    burger.classList.remove("is-open");
    burger.setAttribute("aria-expanded", "false");
    doc.body.style.overflow = "";
  }
  if (burger && nav) {
    burger.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      burger.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      doc.body.style.overflow = open ? "hidden" : "";
    });
    nav.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", closeNav);
    });
  }

  /* ---------- smooth anchor scroll with header offset ---------- */
  doc.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (e) {
      var id = link.getAttribute("href");
      if (id === "#" || id.length < 2) return;
      var target = doc.querySelector(id);
      if (!target) return;
      e.preventDefault();
      var headerH = header ? header.offsetHeight : 0;
      var top = target.getBoundingClientRect().top + window.pageYOffset - headerH + 2;
      window.scrollTo({ top: top, behavior: reduceMotion ? "auto" : "smooth" });
    });
  });
})();
