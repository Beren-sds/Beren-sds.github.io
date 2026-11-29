/* Effects shared by every page. Each one runs only when its element is on
   the page, and every effect respects prefers-reduced-motion. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var header = document.querySelector('.site-header');
  root.classList.add('fx');
  var isDark = function () { return root.getAttribute('data-theme') === 'dark'; };

  /* "Not all those who wander are lost" in Anglo-Saxon runes, word
     separator U+16EB; the moon-letters in the footer (7) */
  var RUNES = '\u16BE\u16A9\u16CF\u16EB\u16AA\u16DA\u16DA\u16EB\u16A6\u16A9\u16CB\u16D6\u16EB\u16B9\u16BB\u16A9\u16EB\u16B9\u16AA\u16BE\u16DE\u16D6\u16B1\u16EB\u16AA\u16B1\u16D6\u16EB\u16DA\u16A9\u16CB\u16CF';

  /* Sunrise and sunset (ms since epoch) from the NOAA sunrise equation.
     cosH > 1 means the sun stays below the horizon all day (polar night),
     cosH < -1 that it never sets (midnight sun). */
  var sunTimes = function (date, lat, lon) {
    var rad = Math.PI / 180;
    var J2000 = Date.UTC(2000, 0, 1, 12);
    var n = Math.round((date.getTime() - J2000) / 864e5 - lon / 360);
    var Jstar = n - lon / 360;
    var M = (357.5291 + 0.98560028 * Jstar) % 360;
    var C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
    var L = (M + C + 180 + 102.9372) % 360;
    var Jtransit = Jstar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
    var dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
    var cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
    var H = Math.acos(Math.max(-1, Math.min(1, cosH))) / rad;
    return { rise: J2000 + (Jtransit - H / 360) * 864e5, set: J2000 + (Jtransit + H / 360) * 864e5, cosH: cosH };
  };

  /* Moon phase from the Moon-Sun elongation E (low-precision lunar
     longitude, Meeus ch. 47), and the Moon's ecliptic longitude and latitude
     (equinox of date; main terms of Meeus Table 47.B); used by the theme
     toggle (14), the contact card (X) and the night sky (12). */
  var moonPhase = function (date) {
    var rad = Math.PI / 180;
    var d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5;
    var Lp = 218.316 + 13.176396 * d;
    var Mp = 134.963 + 13.064993 * d;
    var M = 357.529 + 0.98560028 * d;
    var D = 297.850 + 12.190749 * d;
    var F = 93.272 + 13.229350 * d;
    var moonLon = Lp + 6.289 * Math.sin(Mp * rad) + 1.274 * Math.sin((2 * D - Mp) * rad) + 0.658 * Math.sin(2 * D * rad)
      + 0.214 * Math.sin(2 * Mp * rad) - 0.186 * Math.sin(M * rad) - 0.114 * Math.sin(2 * F * rad);
    var sunLon = 280.459 + 0.98564736 * d + 1.915 * Math.sin(M * rad) + 0.020 * Math.sin(2 * M * rad);
    var moonLat = 5.128 * Math.sin(F * rad) + 0.281 * Math.sin((Mp + F) * rad) + 0.278 * Math.sin((Mp - F) * rad)
      + 0.173 * Math.sin((2 * D - F) * rad) + 0.055 * Math.sin((2 * D - Mp + F) * rad) + 0.046 * Math.sin((2 * D - Mp - F) * rad);
    var E = ((moonLon - sunLon) % 360 + 360) % 360;
    /* New, first quarter, full and last quarter are instants; the name is
       used within half a day of each (the elongation grows 12.19 deg a day),
       and the crescent or gibbous name in between. */
    var off = E - 90 * Math.round(E / 90);
    var name = Math.abs(off) < 6.1 ? ['new moon', 'first quarter', 'full moon', 'last quarter'][Math.round(E / 90) % 4]
      : ['waxing crescent', 'waxing gibbous', 'waning gibbous', 'waning crescent'][Math.floor(E / 90)];
    return { E: E, lit: (1 - Math.cos(E * rad)) / 2, name: name, lon: (moonLon % 360 + 360) % 360, lat: moonLat };
  };
  /* lit part: the outer half-circle on the sunlit side, closed by the
     terminator, an ellipse of half-width |cos E| */
  var moonPath = function (E) {
    var c = Math.cos(E * Math.PI / 180);
    var waxing = E < 180;
    var outer = waxing ? 1 : 0;
    var inner = waxing === (c < 0) ? 1 : 0;
    return 'M7 1A6 6 0 0 ' + outer + ' 7 13A' + (Math.abs(c) * 6).toFixed(2) + ' 6 0 0 ' + inner + ' 7 1Z';
  };

  /* Planets from the JPL approximate Keplerian elements (Standish, Table 1,
     mean ecliptic and equinox J2000, valid 1800 to 2050): a (au), e, I, L,
     longitude of perihelion, longitude of node (deg), then rates per century.
     https://ssd.jpl.nasa.gov/planets/approx_pos.html */
  var ephem = (function () {
    var rad = Math.PI / 180;
    var EL = {
      Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
      Venus: [[0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255], [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
      Earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
      Mars: [[1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
      Jupiter: [[5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
      Saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]]
    };
    var helio = function (name, T) {
      var e0 = EL[name][0], e1 = EL[name][1], k = [];
      for (var i = 0; i < 6; i++) k.push(e0[i] + e1[i] * T);
      var a = k[0], e = k[1], I = k[2] * rad, peri = k[4], node = k[5] * rad;
      var w = (peri - k[5]) * rad;
      var M = ((k[3] - peri) % 360 + 540) % 360 - 180;
      var es = e / rad, E = M + es * Math.sin(M * rad);
      for (var n = 0; n < 6; n++) E += (M - (E - es * Math.sin(E * rad))) / (1 - e * Math.cos(E * rad));
      var xp = a * (Math.cos(E * rad) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E * rad);
      var cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(node), sO = Math.sin(node), cI = Math.cos(I), sI = Math.sin(I);
      return [
        (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
        (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
        sw * sI * xp + cw * sI * yp
      ];
    };
    /* geocentric RA and Dec (deg, J2000) of a planet, the Sun or the Moon;
       the Moon's longitude is brought back from the equinox of date to J2000
       by the general precession, 1.39697 deg per century */
    var radec = function (name, date) {
      var T = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5 / 36525;
      var x, y, z;
      if (name === 'Moon') {
        var m = moonPhase(date), lon = (m.lon - 1.39697 * T) * rad, lat = m.lat * rad;
        x = Math.cos(lat) * Math.cos(lon); y = Math.cos(lat) * Math.sin(lon); z = Math.sin(lat);
      } else {
        var g = helio('Earth', T), p = name === 'Sun' ? [0, 0, 0] : helio(name, T);
        x = p[0] - g[0]; y = p[1] - g[1]; z = p[2] - g[2];
      }
      var ob = 23.43928 * rad;
      var ye = y * Math.cos(ob) - z * Math.sin(ob), ze = y * Math.sin(ob) + z * Math.cos(ob);
      return [((Math.atan2(ye, x) / rad) + 360) % 360, Math.atan2(ze, Math.hypot(x, ye)) / rad];
    };
    /* altitude and azimuth (deg; azimuth from north through east) */
    var altaz = function (ra, dec, date, lat, lon) {
      var d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5;
      var H = (280.46061837 + 360.98564736629 * d + lon - ra) * rad;
      var p = lat * rad, s = dec * rad;
      var alt = Math.asin(Math.sin(p) * Math.sin(s) + Math.cos(p) * Math.cos(s) * Math.cos(H));
      var az = Math.atan2(-Math.cos(s) * Math.sin(H), Math.sin(s) * Math.cos(p) - Math.cos(s) * Math.sin(p) * Math.cos(H));
      return [alt / rad, ((az / rad) + 360) % 360];
    };
    return { radec: radec, altaz: altaz };
  })();

  /* ---- A: aurora behind the header ---- */

  if (header) {
    var aurora = document.createElement('div');
    aurora.className = 'aurora';
    aurora.setAttribute('aria-hidden', 'true');
    aurora.innerHTML = '<i></i><i></i><i></i><i></i>';
    header.insertBefore(aurora, header.firstChild);
  }

  /* ---- Z: a pill that rests on the current nav item and glides to the
     hovered or focused one; desktop layout only (CSS hides it on phones) ---- */
  var nav = document.getElementById('site-nav');
  if (nav) {
    var pill = document.createElement('span');
    pill.className = 'nav-pill';
    pill.setAttribute('aria-hidden', 'true');
    nav.insertBefore(pill, nav.firstChild);
    var current = nav.querySelector('a.is-current');
    var pillTo = function (link) {
      if (!link) { pill.style.opacity = '0'; return; }
      nav.querySelectorAll('a').forEach(function (a) { a.classList.toggle('is-pill', a === link); });
      pill.style.opacity = '1';
      pill.style.width = link.offsetWidth + 'px';
      pill.style.transform = 'translateX(' + link.offsetLeft + 'px)';
    };
    pillTo(current);
    requestAnimationFrame(function () { nav.classList.add('has-pill'); });
    nav.addEventListener('pointerover', function (e) {
      var a = e.target.closest('a');
      if (a && e.pointerType === 'mouse') pillTo(a);
    });
    nav.addEventListener('pointerleave', function () { pillTo(current); });
    nav.addEventListener('focusin', function (e) { if (e.target.matches('a')) pillTo(e.target); });
    nav.addEventListener('focusout', function () { pillTo(current); });
    window.addEventListener('resize', function () { pillTo(current); });
    if (document.fonts) document.fonts.ready.then(function () { pillTo(current); });
  }

  /* ---- 14: the theme toggle is a small sky. The sun stands in it while the
     page is light and the moon, in tonight's phase, while it is dark. Dragging
     whichever is up below the horizon switches the theme; letting go above
     halfway puts it back. A click or the keyboard still toggles as before
     (js/site.js), and the bodies then set and rise on their own. ---- */

  var themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    var tonight = moonPhase(new Date());
    themeBtn.classList.add('is-sky');
    themeBtn.innerHTML = '<svg class="tt-sky" viewBox="0 0 46 30" aria-hidden="true">' +
      '<clipPath id="tt-above"><rect width="46" height="22"/></clipPath>' +
      '<g clip-path="url(#tt-above)">' +
      '<g class="tt-stars"><circle cx="9" cy="7" r="0.8"/><circle cx="37" cy="5" r="0.7"/><circle cx="31" cy="15" r="0.6"/><circle cx="13" cy="16" r="0.6"/></g>' +
      '<g class="tt-sun"><circle cx="23" cy="12" r="4.4"/>' +
      '<path d="M23 4.6V3M23 21V19.4M15.6 12H14M32 12H30.4M17.8 6.8L16.6 5.6M29.4 18.4L28.2 17.2M28.2 6.8L29.4 5.6M16.6 18.4L17.8 17.2"/></g>' +
      '<g class="tt-moon"><g transform="translate(17.17 6.17) scale(0.833)"><circle class="moon-dark" cx="7" cy="7" r="6"/>' +
      '<path class="moon-lit" d="' + moonPath(tonight.E) + '"/></g></g>' +
      '</g><path class="tt-horizon" d="M3 22H43"/></svg>';

    var DROP = 18;
    var drag = null;
    var swallowClick = false;

    themeBtn.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { y: e.clientY, moved: false, p: 0 };
      themeBtn.setPointerCapture(e.pointerId);
    });
    themeBtn.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dy) < 3) return;
      drag.moved = true;
      drag.p = Math.max(0, Math.min(1, dy / DROP));
      themeBtn.classList.add('is-dragging');
      /* --p is how far the sun has set: 0 at noon, 1 below the horizon */
      themeBtn.style.setProperty('--p', isDark() ? 1 - drag.p : drag.p);
    });
    var endDrag = function () {
      if (!drag) return;
      var d = drag;
      drag = null;
      themeBtn.classList.remove('is-dragging');
      if (!d.moved) return;
      swallowClick = true;
      setTimeout(function () {
        swallowClick = false;
        if (d.p <= 0.5) { themeBtn.style.removeProperty('--p'); return; }
        /* hold the dragged position until the theme has flipped, so the
           body carries on from where it was let go */
        var flipped = new MutationObserver(function () {
          flipped.disconnect();
          themeBtn.style.removeProperty('--p');
        });
        flipped.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
        themeBtn.click();
      }, 0);
    };
    themeBtn.addEventListener('pointerup', endDrag);
    themeBtn.addEventListener('pointercancel', endDrag);
    /* a drag ends in a click on the button; the drag has already decided */
    document.addEventListener('click', function (e) {
      if (swallowClick && themeBtn.contains(e.target)) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }, true);
  }

  /* ---- C: publications fade in on scroll; figures tilt toward the cursor ---- */

  var pubs = Array.prototype.slice.call(document.querySelectorAll('.pub-list > li'));
  if (reduce || !('IntersectionObserver' in window)) {
    pubs.forEach(function (li) { li.classList.add('is-in'); });
  } else {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          seen.unobserve(e.target);
        }
      });
    }, { threshold: 0.15 });
    pubs.forEach(function (li, i) {
      li.style.transitionDelay = (i % 5) * 70 + 'ms';
      seen.observe(li);
    });
  }

  if (!reduce) {
    Array.prototype.slice.call(document.querySelectorAll('.pub-teaser')).forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        card.style.transform = 'perspective(600px) rotateX(' + (0.5 - py) * 14 + 'deg) rotateY(' + (px - 0.5) * 16 + 'deg) scale(1.06)';
        card.style.setProperty('--gx', px * 100 + '%');
        card.style.setProperty('--gy', py * 100 + '%');
        card.classList.add('is-tilted');
      });
      card.addEventListener('pointerleave', function () {
        card.style.transform = '';
        card.classList.remove('is-tilted');
      });
    });
  }

  /* ---- D: attention network in the header ----
     Nodes drift slowly; within reach of the cursor each node gets an edge
     whose weight falls off with distance, like one row of an attention map. */

  if (header && window.HTMLCanvasElement) {
    var canvas = document.createElement('canvas');
    canvas.className = 'attn';
    canvas.setAttribute('aria-hidden', 'true');
    header.insertBefore(canvas, aurora ? aurora.nextSibling : header.firstChild);

    var ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = 0, H = 0, nodes = [], query = { x: -999, y: -999 }, running = false;

    var size = function () {
      W = header.clientWidth;
      H = header.clientHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nodes = [];
      for (var i = 0, n = Math.round(W / 22); i < n; i++) {
        nodes.push({
          x: Math.random() * W, y: Math.random() * H,
          vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25
        });
      }
    };

    var rgba = function (a) {
      var hex = getComputedStyle(root).getPropertyValue('--key').trim();
      var v = parseInt(hex.slice(1), 16);
      return 'rgba(' + (v >> 16) + ',' + (v >> 8 & 255) + ',' + (v & 255) + ',' + a.toFixed(3) + ')';
    };

    var draw = function () {
      ctx.clearRect(0, 0, W, H);
      var reach = 150, i, j, a, b, d, w;
      if (!reduce) {
        nodes.forEach(function (p) {
          p.x += p.vx; p.y += p.vy;
          if (p.x < 0 || p.x > W) p.vx *= -1;
          if (p.y < 0 || p.y > H) p.vy *= -1;
        });
      }
      ctx.lineWidth = 1;
      for (i = 0; i < nodes.length; i++) {
        for (j = i + 1; j < nodes.length; j++) {
          a = nodes[i]; b = nodes[j];
          d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 70) {
            ctx.strokeStyle = rgba(0.10 * (1 - d / 70));
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      nodes.forEach(function (p) {
        d = Math.hypot(p.x - query.x, p.y - query.y);
        w = d < reach ? Math.pow(1 - d / reach, 1.6) : 0;
        if (w > 0) {
          ctx.strokeStyle = rgba(0.55 * w);
          ctx.lineWidth = 0.6 + 2.2 * w;
          ctx.beginPath(); ctx.moveTo(query.x, query.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        }
        ctx.fillStyle = rgba(0.22 + 0.6 * w);
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.6 + 2.4 * w, 0, 2 * Math.PI); ctx.fill();
      });
      if (running) requestAnimationFrame(draw);
    };

    header.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = header.getBoundingClientRect();
      query.x = e.clientX - r.left;
      query.y = e.clientY - r.top;
      if (reduce) draw();
    });
    header.addEventListener('pointerleave', function () {
      query.x = query.y = -999;
      if (reduce) draw();
    });
    /* The header changes height when the mobile menu opens, so follow the
       header itself; a window resize alone would leave the canvas stretched. */
    var resized = function () { size(); if (reduce) draw(); };
    if ('ResizeObserver' in window) new ResizeObserver(resized).observe(header);
    else window.addEventListener('resize', resized);

    /* Animate only while the header is on screen and the page is light; in
       the dark theme the night sky over Amsterdam (12) takes its place. */
    var headerSeen = true;
    var netUpdate = function () {
      var want = headerSeen && !isDark();
      canvas.style.visibility = isDark() ? 'hidden' : '';
      if (want && !running && !reduce) { running = true; requestAnimationFrame(draw); }
      if (!want) running = false;
    };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) { headerSeen = entries[0].isIntersecting; netUpdate(); }).observe(header);
    }
    new MutationObserver(netUpdate).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    size();
    draw();
    netUpdate();
  }

  /* ---- 12: the sky over Amsterdam right now, in the dark theme. The header
     is a 360 degree panorama of the band just above the horizon, seen facing
     south: east on the left, south in the middle, west on the right, north at
     both ends, one scale across and up so the constellations keep their
     shapes. Stars to magnitude 4, the Moon in its phase and the naked-eye
     planets; Venus is named
     for Earendil, whose star it is in Tolkien. Hovering names a star. The
     stars fade while the sun is up in Amsterdam. Positions use J2000
     coordinates without precession, within half a degree of the true sky.
     Star data: HYG Database v4.1 (astronexus), CC BY-SA 4.0. ---- */

  if (header && window.HTMLCanvasElement) {
    var STARS = [[101.29,-16.72,-1.4,"Sirius"],[213.92,19.18,-0.1,"Arcturus"],[279.23,38.78,0.0,"Vega"],[79.17,46.0,0.1,"Capella"],[78.63,-8.2,0.2,"Rigel"],[114.83,5.22,0.4,"Procyon"],[88.79,7.41,0.5,"Betelgeuse"],[297.7,8.87,0.8,"Altair"],[68.98,16.51,0.9,"Aldebaran"],[201.3,-11.16,1.0,"Spica"],[247.35,-26.43,1.1,"Antares"],[116.33,28.03,1.2,"Pollux"],[310.36,45.28,1.2,"Deneb"],[344.41,-29.62,1.2,"Fomalhaut"],[152.09,11.97,1.4,"Regulus"],[104.66,-28.97,1.5,"Adhara"],[81.28,6.35,1.6,"Bellatrix"],[81.57,28.61,1.6,"Elnath"],[113.65,31.89,1.6,"Castor"],[263.4,-37.1,1.6,"Shaula"],[84.05,-1.2,1.7,"Alnilam"],[85.19,-1.94,1.7,"Alnitak"],[51.08,49.86,1.8,"Mirfak"],[107.1,-26.39,1.8,"Wezen"],[165.93,61.75,1.8,"Dubhe"],[193.51,55.96,1.8,"Alioth"],[276.04,-34.38,1.8,"Kaus Australis"],[89.88,44.95,1.9,"Menkalinan"],[99.43,16.4,1.9,"Alhena"],[206.89,49.31,1.9,"Alkaid"],[10.9,-17.99,2.0,"Diphda"],[31.79,23.46,2.0,"Hamal"],[37.95,89.26,2.0,"Polaris"],[95.67,-17.96,2.0,"Mirzam"],[141.9,-8.66,2.0,"Alphard"],[154.99,19.84,2.0,"Algieba"],[283.82,-26.3,2.0,"Nunki"],[2.1,29.09,2.1,"Alpheratz"],[14.18,60.72,2.1,"Cih"],[17.43,35.62,2.1,"Mirach"],[30.97,42.33,2.1,"Almach"],[47.04,40.96,2.1,"Algol"],[86.94,-9.67,2.1,"Saiph"],[177.26,14.57,2.1,"Denebola"],[211.67,-36.37,2.1,"Menkent"],[222.68,74.16,2.1,"Kochab"],[263.73,12.56,2.1,"Rasalhague"],[10.13,56.54,2.2,"Schedar"],[83.0,-0.3,2.2,"Mintaka"],[200.98,54.93,2.2,"Mizar"],[233.67,26.71,2.2,"Alphecca"],[269.15,51.49,2.2,"Eltanin"],[305.56,40.26,2.2,"Sadr"],[2.29,59.15,2.3,"Caph"],[165.46,56.38,2.3,"Merak"],[240.08,-22.62,2.3,"Dschubba"],[252.54,-34.29,2.3,"Larawag"],[178.46,53.69,2.4,"Phecda"],[221.25,27.07,2.4,"Izar"],[257.59,-15.72,2.4,"Sabik"],[265.62,-39.03,2.4,"κ Sco"],[326.05,9.88,2.4,"Enif"],[345.94,28.08,2.4,"Scheat"],[45.57,4.09,2.5,"Menkar"],[111.02,-29.3,2.5,"Aludra"],[249.29,-10.57,2.5,"ζ Oph"],[311.55,33.97,2.5,"Aljanah"],[319.64,62.59,2.5,"Alderamin"],[346.19,15.21,2.5,"Markab"],[28.66,20.81,2.6,"Sheratan"],[83.18,-17.82,2.6,"Arneb"],[84.91,-34.07,2.6,"Phact"],[89.93,37.21,2.6,"Mahasim"],[168.53,20.52,2.6,"Zosma"],[183.95,-17.54,2.6,"Gienah"],[188.6,-23.4,2.6,"Kraz"],[229.25,-9.38,2.6,"Zubeneschamali"],[236.07,6.43,2.6,"Unukalhai"],[241.36,-19.81,2.6,"Acrab"],[285.65,-29.88,2.6,"Ascella"],[21.45,60.24,2.7,"Ruchbah"],[74.25,33.17,2.7,"Hassaleh"],[109.29,-37.1,2.7,"π Pup"],[190.42,-1.45,2.7,"Porrima"],[208.67,18.4,2.7,"Muphrid"],[243.59,-3.69,2.7,"Yed Prior"],[246.0,61.51,2.7,"Athebyne"],[262.69,-37.3,2.7,"Lesath"],[275.25,-29.83,2.7,"Kaus Media"],[296.56,10.61,2.7,"Tarazed"],[3.31,15.18,2.8,"Algenib"],[58.53,31.88,2.8,"ζ Per"],[76.96,-5.09,2.8,"Cursa"],[82.06,-20.76,2.8,"Nihal"],[83.86,-5.91,2.8,"Hatysa"],[121.89,-24.3,2.8,"Tureis"],[200.15,-36.71,2.8,"ι Cen"],[222.72,-16.04,2.8,"Zubenelgenubi"],[247.56,21.49,2.8,"Kornephoros"],[248.97,-28.22,2.8,"Paikauhale"],[250.32,31.6,2.8,"ζ Her"],[258.66,14.39,2.8,"Rasalgethi"],[262.61,52.3,2.8,"Rastaban"],[265.87,4.57,2.8,"Cebalrai"],[276.99,-25.42,2.8,"Kaus Borealis"],[46.2,53.51,2.9,"γ Per"],[56.87,24.11,2.9,"Alcyone"],[59.46,40.01,2.9,"ε Per"],[95.74,22.51,2.9,"Tejat"],[111.79,8.29,2.9,"Gomeisa"],[187.47,-16.52,2.9,"Algorab"],[194.01,38.32,2.9,"Cor Caroli"],[195.54,10.96,2.9,"Vindemiatrix"],[239.71,-26.11,2.9,"Fang"],[245.3,-25.59,2.9,"Alniyat"],[287.44,-21.02,2.9,"Albaldah"],[296.24,45.13,2.9,"Fawaris"],[322.89,-5.57,2.9,"Sadalsuud"],[326.76,-16.13,2.9,"Deneb Algedi"],[340.75,30.22,2.9,"Matar"],[32.39,34.99,3.0,"β Tri"],[55.73,47.79,3.0,"δ Per"],[59.51,-13.51,3.0,"Zaurak"],[75.49,43.82,3.0,"Almaaz"],[84.41,21.14,3.0,"Tianguan"],[95.08,-30.06,3.0,"Furud"],[105.76,-23.83,3.0,"ο2 CMa"],[146.46,23.77,3.0,"Ras Elased Australis"],[167.42,44.5,3.0,"ψ UMa"],[182.53,-22.62,3.0,"ε Crv"],[199.73,-23.17,3.0,"γ Hya"],[218.02,38.31,3.0,"Seginus"],[230.18,71.83,3.0,"Pherkad"],[252.97,-38.05,3.0,"Xamidimura"],[271.45,-30.42,3.0,"Alnasl"],[286.35,13.86,3.0,"Okab"],[292.68,27.96,3.0,"Albireo"],[305.25,-14.78,3.0,"Dabih"],[328.48,-37.36,3.0,"Aldhanab"],[331.45,-0.32,3.0,"Sadalmelik"],[87.74,-35.77,3.1,"Wazn"],[100.98,25.13,3.1,"Mebsuta"],[133.85,5.95,3.1,"ζ Hya"],[134.8,48.04,3.1,"Talitha"],[140.26,34.39,3.1,"α Lyn"],[155.58,41.5,3.1,"Tania Australis"],[162.41,-16.19,3.1,"ν Hya"],[258.76,24.84,3.1,"Sarin"],[274.41,-36.76,3.1,"η Sgr"],[288.14,67.66,3.1,"Altais"],[72.46,6.96,3.2,"Tabit"],[76.37,-22.37,3.2,"ε Lep"],[76.63,41.23,3.2,"Haedus"],[143.22,51.68,3.2,"θ UMa"],[211.59,-26.68,3.2,"π Hya"],[226.02,-25.28,3.2,"Brachium"],[244.58,-4.69,3.2,"Yed Posterior"],[254.42,9.38,3.2,"κ Oph"],[257.2,65.71,3.2,"Aldhibah"],[258.76,36.81,3.2,"π Her"],[267.46,-37.04,3.2,"Fuyue"],[275.33,-2.9,3.2,"η Ser"],[281.41,-26.99,3.2,"φ Sgr"],[284.74,32.69,3.2,"Sulafat"],[302.83,-0.82,3.2,"θ Aql"],[318.23,30.23,3.2,"ζ Cyg"],[322.16,70.56,3.2,"Alfirk"],[354.84,77.63,3.2,"Errai"],[9.83,30.86,3.3,"δ And"],[46.29,38.84,3.3,"ρ Per"],[78.23,-16.21,3.3,"μ Lep"],[93.72,22.51,3.3,"Propus"],[117.32,-24.86,3.3,"Azmidi"],[168.56,15.43,3.3,"Chertan"],[183.86,57.03,3.3,"Megrez"],[231.23,58.97,3.3,"Edasich"],[260.5,-25.0,3.3,"θ Oph"],[269.76,-9.77,3.3,"ν Oph"],[286.74,-27.67,3.3,"τ Sgr"],[343.66,-15.82,3.3,"Skat"],[28.27,29.58,3.4,"Mothallah"],[28.6,63.67,3.4,"Segin"],[60.17,12.49,3.4,"λ Tau"],[67.17,15.87,3.4,"Chamukuy"],[81.12,-2.4,3.4,"η Ori"],[83.78,9.93,3.4,"Meissa"],[101.32,12.9,3.4,"Alzirr"],[127.57,60.72,3.4,"Muscida"],[131.69,6.42,3.4,"Ashlesha"],[154.17,23.42,3.4,"Adhafera"],[193.9,3.4,3.4,"Minelauva"],[203.67,-0.6,3.4,"Heze"],[240.03,-38.4,3.4,"η Lup"],[266.61,27.72,3.4,"μ Her"],[286.56,-4.88,3.4,"λ Aql"],[291.37,3.11,3.4,"δ Aql"],[311.32,61.84,3.4,"η Cep"],[332.71,58.2,3.4,"ζ Cep"],[340.37,10.83,3.4,"Homam"],[12.27,57.82,3.5,"Achird"],[17.15,-10.18,3.5,"η Cet"],[26.02,-15.94,3.5,"τ Cet"],[40.83,3.24,3.5,"Kaffaljidhma"],[55.81,-9.76,3.5,"Rana"],[64.47,-33.8,3.5,"υ4 Eri"],[67.15,19.18,3.5,"Ain"],[86.74,-14.82,3.5,"ζ Lep"],[102.46,-32.51,3.5,"κ CMa"],[105.43,-27.93,3.5,"Nganurganity"],[110.03,21.98,3.5,"Wasat"],[124.13,9.19,3.5,"Tarf"],[145.29,9.89,3.5,"Subra"],[151.83,16.76,3.5,"η Leo"],[154.27,42.91,3.5,"Tania Borealis"],[169.62,33.09,3.5,"Alula Borealis"],[173.25,-31.86,3.5,"ξ Hya"],[225.49,40.39,3.5,"Nekkar"],[228.88,33.31,3.5,"δ Boo"],[237.41,-3.43,3.5,"μ Ser"],[250.72,38.92,3.5,"η Her"],[264.4,-15.4,3.5,"ξ Ser"],[275.26,72.73,3.5,"χ Dra"],[282.52,33.36,3.5,"Sheliak"],[284.43,-21.11,3.5,"ξ2 Sgr"],[299.69,19.49,3.5,"γ Sge"],[332.55,6.2,3.5,"Biham"],[342.42,66.2,3.5,"ι Cep"],[342.5,24.6,3.5,"Sadalbari"],[4.86,-8.82,3.6,"ι Cet"],[21.01,-8.18,3.6,"θ Cet"],[22.87,15.35,3.6,"Alpherg"],[24.5,48.63,3.6,"Nembus"],[42.5,27.26,3.6,"Bharani"],[51.2,9.03,3.6,"ο Tau"],[57.29,24.05,3.6,"Atlas"],[64.95,15.63,3.6,"Prima Hyadum"],[79.4,-6.84,3.6,"τ Ori"],[86.12,-22.45,3.6,"γ Lep"],[103.2,33.96,3.6,"θ Gem"],[109.52,16.54,3.6,"λ Gem"],[116.11,24.4,3.6,"κ Gem"],[116.31,-37.97,3.6,""],[135.91,47.16,3.6,"Alkaphrah"],[142.88,63.06,3.6,"23 UMa"],[152.65,-12.35,3.6,"λ Hya"],[169.84,-14.78,3.6,"δ Crt"],[177.67,1.76,3.6,"Zavijava"],[217.96,30.37,3.6,"ρ Boo"],[230.45,-36.26,3.6,"φ1 Lup"],[234.26,-28.14,3.6,"υ Lib"],[236.55,15.42,3.6,"β Ser"],[253.08,-38.02,3.6,"Pipirima"],[304.51,-12.54,3.6,"Algedi"],[309.39,14.6,3.6,"Rotanev"],[337.21,-0.02,3.6,"ζ1 Aqr"],[345.48,42.33,3.6,"ο And"],[9.24,53.9,3.7,"Fulu"],[27.87,-10.34,3.7,"Baten Kaitos"],[49.88,-21.76,3.7,"τ4 Eri"],[51.79,9.73,3.7,"ξ Tau"],[53.23,-9.46,3.7,"Ran"],[56.22,24.11,3.7,"Electra"],[72.8,5.61,3.7,"π4 Ori"],[73.56,2.44,3.7,"π5 Ori"],[75.62,41.08,3.7,"Saclateni"],[89.1,-14.17,3.7,"η Lep"],[89.88,54.28,3.7,"δ Aur"],[130.9,-33.19,3.7,"α Pyx"],[176.51,47.78,3.7,"Taiyangshou"],[211.1,64.38,3.7,"Thuban"],[221.56,1.89,3.7,"109 Vir"],[231.96,29.11,3.7,"Nusakan"],[234.66,-29.78,3.7,"τ Lib"],[237.7,4.48,3.7,"ε Ser"],[245.48,19.15,3.7,"γ Her"],[268.38,56.87,3.7,"Grumium"],[269.44,29.25,3.7,"ξ Her"],[271.84,9.56,3.7,"72 Oph"],[296.85,18.53,3.7,"δ Sge"],[298.83,6.41,3.7,"Alshain"],[316.23,43.93,3.7,"ξ Cyg"],[318.7,38.05,3.7,"τ Cyg"],[325.02,-16.66,3.7,"Nashira"],[343.15,-7.58,3.7,"λ Aqr"],[347.36,-21.17,3.7,"88 Aqr"],[349.29,3.28,3.7,"γ Psc"],[30.51,2.76,3.8,"Alrescha"],[42.67,55.9,3.8,"Miram"],[47.37,44.86,3.8,"Misam"],[48.02,-28.99,3.8,"Dalim"],[56.08,32.29,3.8,"Atik"],[56.3,42.58,3.8,"ν Per"],[65.73,17.54,3.8,"Secunda Hyadum"],[67.14,15.96,3.8,"θ1 Tau"],[68.89,-30.56,3.8,"Theemin"],[84.69,-2.6,3.8,"σ Ori"],[87.83,-20.88,3.8,"δ Lep"],[97.2,-7.03,3.8,"β Mon"],[111.43,27.8,3.8,"ι Gem"],[114.71,-26.8,3.8,""],[139.71,36.8,3.8,"38 Lyn"],[147.75,59.04,3.8,"υ UMa"],[156.52,-16.84,3.8,"μ Hya"],[158.2,9.31,3.8,"ρ Leo"],[163.33,34.21,3.8,"Praecipua"],[172.85,69.33,3.8,"Giausar"],[220.29,13.73,3.8,"ζ Boo"],[233.7,10.54,3.8,"δ Ser"],[235.69,26.3,3.8,"γ CrB"],[247.73,1.98,3.8,"Marfik"],[264.87,46.01,3.8,"ι Her"],[266.97,2.71,3.8,"γ Oph"],[271.89,28.76,3.8,"ο Her"],[273.44,-21.06,3.8,"Polis"],[286.17,-21.74,3.8,"ο Sgr"],[289.28,53.37,3.8,"κ Cyg"],[292.43,51.73,3.8,"ι2 Cyg"],[297.04,70.27,3.8,"ε Dra"],[303.41,46.74,3.8,"31 Cyg"],[309.91,15.91,3.8,"Sualocin"],[311.92,-9.5,3.8,"Albali"],[321.67,-22.41,3.8,"ζ Cap"],[331.75,25.35,3.8,"ι Peg"],[337.82,50.28,3.8,"α Lac"],[354.39,46.46,3.8,"λ And"],[14.19,38.5,3.9,"μ And"],[28.38,19.29,3.9,"Mesarthim"],[43.56,52.76,3.9,"τ Per"],[44.11,-8.9,3.9,"Azha"],[56.46,24.37,3.9,"Maia"],[60.79,5.99,3.9,"ν Tau"],[69.08,-3.35,3.9,"ν Eri"],[69.55,-14.3,3.9,"Sceptrum"],[82.8,-35.47,3.9,"ε Col"],[95.53,-33.44,3.9,"δ Col"],[103.53,-24.18,3.9,"ο1 CMa"],[115.31,-9.55,3.9,"α Mon"],[115.95,-28.95,3.9,"3 Pup"],[126.42,-3.91,3.9,""],[131.17,18.15,3.9,"Asellus Australis"],[138.59,2.31,3.9,"θ Hya"],[144.96,-1.14,3.9,"Ukdah"],[148.19,26.01,3.9,"Rasalas"],[184.98,-0.67,3.9,"Zaniah"],[188.37,69.79,3.9,"κ Dra"],[202.76,-39.41,3.9,""],[220.77,-5.66,3.9,"μ Vir"],[233.88,-14.79,3.9,"Zubenelhakrabi"],[239.11,15.66,3.9,"γ Ser"],[239.22,-29.21,3.9,"Iklil"],[241.7,-20.67,3.9,"ω1 Sco"],[244.94,46.31,3.9,"τ Her"],[255.07,30.93,3.9,"ε Her"],[269.06,37.25,3.9,"θ Her"],[270.16,2.93,3.9,"67 Oph"],[275.92,21.77,3.9,"109 Her"],[278.8,-8.24,3.9,"α Sct"],[290.42,-17.85,3.9,"ρ1 Sgr"],[298.12,1.01,3.9,"η Aql"],[299.08,35.08,3.9,"η Cyg"],[314.29,41.17,3.9,"ν Cyg"],[318.96,5.25,3.9,"Kitalpha"],[335.41,-1.39,3.9,"Sadachbia"],[30.0,-21.08,4.0,"υ Cet"],[30.86,72.42,4.0,"50 Cas"],[59.74,35.79,4.0,"Menkib"],[62.17,47.71,4.0,"48 Per"],[66.01,-34.02,4.0,"Beemim"],[87.87,39.15,4.0,"ν Aur"],[93.71,-6.27,4.0,"γ Mon"],[99.17,-19.26,4.0,"ν2 CMa"],[130.03,-35.31,4.0,"β Pyx"],[135.16,41.78,4.0,""],[170.98,10.53,4.0,"ι Leo"],[201.31,54.99,4.0,"Alcor"],[237.74,-33.63,4.0,"χ Lup"],[243.0,-19.46,4.0,"Jabbah"],[303.87,47.71,4.0,"32 Cyg"],[323.5,45.59,4.0,"ρ Cyg"],[341.63,23.57,4.0,"λ Peg"],[350.74,-20.1,4.0,"98 Aqr"],[200.98,54.92,4.0,"ζ UMa"]];
    var PLANETS = { Mercury: [1.4, '#e9e2d4'], Venus: [2.6, '#fff4d6'], Mars: [1.8, '#ffb08a'], Jupiter: [2.2, '#fbf0dc'], Saturn: [1.9, '#f3e2b0'] };
    var AMS = [52.37, 4.90];
    var starCanvas = document.createElement('canvas');
    starCanvas.className = 'night-sky';
    starCanvas.setAttribute('aria-hidden', 'true');
    header.insertBefore(starCanvas, canvas.nextSibling);
    var sky2d = starCanvas.getContext('2d');
    var SKW = 0, SKH = 0, shown = [], fade = 1, hover = null, skyOn = false, skySeen = true, placedAt = 0;

    var placeStars = function () {
      var now = new Date();
      var k = SKW / 360;
      shown = [];
      var put = function (ra, dec, item, parallax) {
        var h = ephem.altaz(ra, dec, now, AMS[0], AMS[1]);
        /* the Moon is close enough to sit about 0.95 deg lower for an
           observer on the surface than for the centre of the Earth */
        if (parallax) h[0] -= 0.95 * Math.cos(h[0] * Math.PI / 180);
        var y = SKH - h[0] * k;
        if (h[0] < 0 || y < -4) return;
        item.x = h[1] * k;
        item.y = y;
        shown.push(item);
      };
      STARS.forEach(function (s) {
        put(s[0], s[1], { r: Math.max(0.6, 1.9 - 0.32 * s[2]), a: Math.min(1, 0.35 + (4.2 - s[2]) * 0.17), name: s[3], tw: Math.random() * 6.3 });
      });
      Object.keys(PLANETS).forEach(function (p) {
        var rd = ephem.radec(p, now);
        put(rd[0], rd[1], { r: PLANETS[p][0], a: 1, color: PLANETS[p][1], name: p === 'Venus' ? 'Eärendil (Venus)' : p, planet: true });
      });
      var mp = moonPhase(now), mrd = ephem.radec('Moon', now);
      put(mrd[0], mrd[1], { r: 4.5, a: 1, moon: new Path2D(moonPath(mp.E)), planet: true,
        name: 'Moon, ' + mp.name + ', ' + Math.round(mp.lit * 100) + '% lit' }, true);
      var sun = ephem.radec('Sun', now);
      var sunAlt = ephem.altaz(sun[0], sun[1], now, AMS[0], AMS[1])[0];
      fade = sunAlt >= 0 ? 0.3 : sunAlt <= -12 ? 1 : 0.3 - 0.7 * sunAlt / 12;
      placedAt = now.getTime();
    };

    var drawSky = function (t) {
      if (Date.now() - placedAt > 60000) placeStars();
      sky2d.clearRect(0, 0, SKW, SKH);
      shown.forEach(function (s) {
        var a = s.a * fade * (s.planet || reduce ? 1 : 0.82 + 0.18 * Math.sin((t || 0) / 650 + s.tw));
        sky2d.globalAlpha = a;
        if (s.moon) {
          /* drawn larger than its true half degree so the phase shows */
          sky2d.save();
          sky2d.translate(s.x - s.r * 7 / 6, s.y - s.r * 7 / 6);
          sky2d.scale(s.r / 6, s.r / 6);
          sky2d.fillStyle = '#2a2f52';
          sky2d.beginPath();
          sky2d.arc(7, 7, 6, 0, 2 * Math.PI);
          sky2d.fill();
          sky2d.shadowBlur = 10;
          sky2d.shadowColor = 'rgba(246, 231, 189, 0.7)';
          sky2d.fillStyle = '#f6e7bd';
          sky2d.fill(s.moon);
          sky2d.restore();
          return;
        }
        sky2d.fillStyle = s.color || '#e8edff';
        sky2d.shadowBlur = s.planet ? 8 : 0;
        sky2d.shadowColor = s.color || '#e8edff';
        sky2d.beginPath();
        sky2d.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
        sky2d.fill();
      });
      sky2d.shadowBlur = 0;
      if (hover) {
        sky2d.globalAlpha = 0.9;
        sky2d.strokeStyle = '#dbe3ff';
        sky2d.lineWidth = 1;
        sky2d.beginPath();
        sky2d.arc(hover.x, hover.y, hover.r + 4, 0, 2 * Math.PI);
        sky2d.stroke();
        sky2d.font = '500 11px Inter, Helvetica, Arial, sans-serif';
        sky2d.fillStyle = '#dbe3ff';
        var tw = sky2d.measureText(hover.name).width;
        var lx = hover.x + hover.r + 8 + tw > SKW ? hover.x - hover.r - 8 - tw : hover.x + hover.r + 8;
        var ly = Math.max(12, Math.min(SKH - 4, hover.y + 4));
        sky2d.fillStyle = 'rgba(14, 17, 38, 0.8)';
        sky2d.fillRect(lx - 4, ly - 11, tw + 8, 15);
        sky2d.fillStyle = '#dbe3ff';
        sky2d.fillText(hover.name, lx, ly);
        sky2d.globalAlpha = 0.45;
        sky2d.font = '600 9px Inter, Helvetica, Arial, sans-serif';
        ['N', 'E', 'S', 'W', 'N'].forEach(function (c, i) {
          sky2d.fillText(c, Math.max(2, Math.min(SKW - 8, i * SKW / 4 - 3)), SKH - 4);
        });
      }
      sky2d.globalAlpha = 1;
      if (skyOn && !reduce) requestAnimationFrame(drawSky);
    };

    var skySize = function () {
      SKW = header.clientWidth;
      SKH = header.clientHeight;
      starCanvas.width = SKW * dpr;
      starCanvas.height = SKH * dpr;
      sky2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      placeStars();
      if (!skyOn || reduce) drawSky();
    };
    var skyUpdate = function () {
      var want = isDark() && skySeen;
      starCanvas.style.visibility = isDark() ? '' : 'hidden';
      if (want && !skyOn) { skyOn = true; placeStars(); requestAnimationFrame(drawSky); }
      if (!want) skyOn = false;
    };

    header.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || !isDark()) return;
      var r = header.getBoundingClientRect();
      var mx = e.clientX - r.left, my = e.clientY - r.top, best = null, bd = 12;
      shown.forEach(function (s) {
        var d = Math.hypot(s.x - mx, s.y - my);
        if (s.name && d < bd) { bd = d; best = s; }
      });
      hover = best;
      if (reduce) drawSky();
    });
    header.addEventListener('pointerleave', function () {
      hover = null;
      if (reduce && isDark()) drawSky();
    });
    if ('ResizeObserver' in window) new ResizeObserver(skySize).observe(header);
    else window.addEventListener('resize', skySize);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) { skySeen = entries[0].isIntersecting; skyUpdate(); }).observe(header);
    }
    new MutationObserver(skyUpdate).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    skySize();
    skyUpdate();
  }

  /* ---- E + Q: aurora ring around the profile photo; it flips on hover ---- */

  var avatar = document.querySelector('.profile-avatar');
  if (avatar) {
    var ring = document.createElement('span');
    ring.className = 'avatar-ring';
    var glow = document.createElement('span');
    glow.className = 'avatar-glow';
    glow.setAttribute('aria-hidden', 'true');
    var flip = document.createElement('span');
    flip.className = 'avatar-flip';
    var back = document.createElement('span');
    back.className = 'avatar-back';
    back.setAttribute('aria-hidden', 'true');
    back.innerHTML = '<img src="images/albums/arctic/thumb/me-aurora.jpg" alt="" loading="lazy"><span>UNDER THE AURORA</span>';
    avatar.parentNode.insertBefore(flip, avatar);
    flip.appendChild(ring);
    ring.appendChild(glow);
    ring.appendChild(avatar);
    ring.appendChild(back);
  }

  /* ---- I: snow over the page in dark mode ----
     The loop runs only while the dark theme is on and the tab is visible. */

  if (!reduce && window.HTMLCanvasElement) {
    var snow = document.createElement('canvas');
    snow.className = 'snow';
    snow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(snow);

    var sctx = snow.getContext('2d');
    var sdpr = Math.min(2, window.devicePixelRatio || 1);
    var SW = 0, SH = 0, flakes = [], snowing = false;

    var snowSize = function () {
      SW = window.innerWidth;
      SH = window.innerHeight;
      snow.width = SW * sdpr;
      snow.height = SH * sdpr;
      sctx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
      var n = Math.round(SW * SH / 9000);
      while (flakes.length < n) {
        flakes.push({
          x: Math.random() * SW, y: Math.random() * SH,
          r: 0.6 + Math.random() * 2.2, v: 0.25 + Math.random() * 0.8, phase: Math.random() * 6
        });
      }
      flakes.length = n;
    };

    var fall = function (t) {
      if (!snowing) return;
      sctx.clearRect(0, 0, SW, SH);
      flakes.forEach(function (f) {
        f.y += f.v;
        f.x += Math.sin(t / 1400 + f.phase) * 0.35;
        if (f.y > SH + 4) { f.y = -4; f.x = Math.random() * SW; }
        sctx.fillStyle = 'rgba(235, 240, 255, ' + (0.3 + f.r / 4.6).toFixed(3) + ')';
        sctx.beginPath();
        sctx.arc(f.x, f.y, f.r, 0, 2 * Math.PI);
        sctx.fill();
      });
      requestAnimationFrame(fall);
    };

    var updateSnow = function () {
      var want = root.getAttribute('data-theme') === 'dark' && !document.hidden;
      if (want && !snowing) { snowing = true; requestAnimationFrame(fall); }
      if (!want && snowing) { snowing = false; sctx.clearRect(0, 0, SW, SH); }
    };

    snowSize();
    window.addEventListener('resize', snowSize);
    document.addEventListener('visibilitychange', updateSnow);
    new MutationObserver(updateSnow).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    updateSnow();
  }

  /* ---- J: reading progress along the top edge ---- */

  var bar = document.createElement('div');
  bar.className = 'read-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var updateProgress = function () {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.setProperty('--progress', max > 0 ? Math.min(1, window.scrollY / max) : 0);
  };
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);
  updateProgress();

  /* ---- K: section heading rules draw in when the heading is in view ---- */

  var headings = Array.prototype.slice.call(document.querySelectorAll('.prose h2'));
  if (reduce || !('IntersectionObserver' in window)) {
    headings.forEach(function (h) { h.classList.add('is-drawn'); });
  } else {
    var drawn = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('is-drawn');
          drawn.unobserve(e.target);
        }
      });
    }, { threshold: 1 });
    headings.forEach(function (h) { drawn.observe(h); });
  }

  /* ---- P: mountain ridge and aurora in the footer ---- */

  var footer = document.querySelector('.site-footer');
  if (footer) {
    var ridge = document.createElement('div');
    ridge.className = 'ridge';
    ridge.setAttribute('aria-hidden', 'true');
    ridge.innerHTML =
      '<div class="ridge-sky"><i></i><i></i><i></i></div>' +
      '<svg viewBox="0 0 1200 120" preserveAspectRatio="none">' +
      '<path class="ridge-far" d="M0 120V82L70 60L130 74L210 34L280 66L350 48L430 72L520 26L580 50L640 40L720 68L800 30L860 54L930 44L1010 70L1090 40L1150 60L1200 50V120Z"/>' +
      '</svg>' +
      '<div class="ridge-door"><svg viewBox="0 0 40 60">' +
      '<path class="door-glow" d="M8 60V29A12 12 0 0 1 32 29V60Z"/>' +
      '<path class="door-leaf door-leaf-l" d="M8 60V29A12 12 0 0 1 20 17V60Z"/>' +
      '<path class="door-leaf door-leaf-r" d="M20 60V17A12 12 0 0 1 32 29V60Z"/>' +
      '<path class="door-line" pathLength="1" d="M4 60V29A16 16 0 0 1 36 29V60M8 60V29A12 12 0 0 1 32 29V60"/>' +
      '<path class="door-line door-star" pathLength="1" d="M20 1V11M15 6H25M16.5 2.5L23.5 9.5M23.5 2.5L16.5 9.5"/>' +
      '</svg></div>' +
      '<div class="ogham-stone" tabindex="0" role="img" aria-label="BEREN in Ogham">' +
      '<svg viewBox="0 0 46 84" preserveAspectRatio="none" aria-hidden="true"><path class="stone" d="M6 84L9 40L7 22L15 6L27 1L37 9L40 26L38 50L41 84Z"/><path class="stem" d="M30 80L31 8"/></svg>' +
      '<span class="ogham" aria-hidden="true">\u169B\u1681\u1693\u168F\u1693\u1685\u169C</span>' +
      '</div>' +
      '<svg viewBox="0 0 1200 120" preserveAspectRatio="none">' +
      '<path class="ridge-near" d="M0 120V98L90 84L170 100L260 76L330 94L420 82L500 102L590 74L660 92L760 80L840 100L930 78L1010 94L1110 82L1200 96V120Z"/>' +
      '</svg>' +
      '<div class="ridge-band"></div>';
    footer.insertBefore(ridge, footer.firstChild);
    ridge.removeAttribute('aria-hidden');
    ridge.querySelectorAll(':scope > svg, .ridge-sky, .ridge-band, .ridge-door').forEach(function (el) { el.setAttribute('aria-hidden', 'true'); });

    /* 9: the Ogham stone shows its reading on hover or keyboard focus, and
       on a tap for touch screens. The note lives on the footer itself so the
       near ridge, which covers the foot of the stone, does not cover it. */
    var stone = ridge.querySelector('.ogham-stone');
    var stoneTip = document.createElement('span');
    stoneTip.className = 'ogham-tip';
    stoneTip.setAttribute('aria-hidden', 'true');
    stoneTip.innerHTML = '<b>\u169B\u1681\u1693\u168F\u1693\u1685\u169C</b>BEREN, cut in Ogham, the early Irish alphabet, read upward along the edge of the stone.';
    footer.appendChild(stoneTip);
    var showTip = function (on) { footer.classList.toggle('ogham-on', on); };
    stone.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') showTip(true); });
    stone.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') showTip(false); });
    stone.addEventListener('focus', function () { if (stone.matches(':focus-visible')) showTip(true); });
    stone.addEventListener('blur', function () { showTip(false); });
    stone.addEventListener('click', function () { showTip(!footer.classList.contains('ogham-on')); });

    /* Ogham and runic glyphs come from Noto, subset to the characters used */
    var glyphFont = document.createElement('link');
    glyphFont.rel = 'stylesheet';
    glyphFont.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Ogham&family=Noto+Sans+Runic&display=swap&text=' +
      encodeURIComponent('\u169B\u1681\u1693\u168F\u1685\u169C' + RUNES);
    document.head.appendChild(glyphFont);
  }

  /* ---- 7: moon-letters. A line of runes above the footer ridge that can
     be read only at night in Amsterdam, and only where the cursor shines
     its light; a click (or a tap) reads the whole line. By day a note says
     to come back after dark. ---- */
  if (footer) {
    var moonLetters = document.createElement('div');
    moonLetters.className = 'moon-letters';
    moonLetters.innerHTML =
      '<span class="ml-runes" aria-hidden="true">' + RUNES.split('\u16EB').join('\u16EB<wbr>') + '</span>' +
      '<span class="ml-gloss">\u201CNot all those who wander are lost\u201D, in Anglo-Saxon runes</span>' +
      '<span class="ml-day">Moon-letters are hidden here. Come back after dark in Amsterdam.</span>';
    footer.appendChild(moonLetters);
    var mlRunes = moonLetters.querySelector('.ml-runes');

    var nightCheck = function () {
      var now = Date.now();
      var sun = sunTimes(new Date(), 52.37, 4.90);
      footer.classList.toggle('is-night', now < sun.rise || now >= sun.set);
    };
    nightCheck();
    setInterval(nightCheck, 60000);

    footer.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = mlRunes.getBoundingClientRect();
      mlRunes.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      mlRunes.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
    footer.addEventListener('pointerleave', function () {
      mlRunes.style.removeProperty('--mx');
      mlRunes.style.removeProperty('--my');
    });
    mlRunes.addEventListener('click', function () {
      if (footer.classList.contains('is-night')) moonLetters.classList.toggle('is-read');
    });
  }

  /* ---- R: sheen on CORE A* / CCF A venue pills, staggered ---- */

  Array.prototype.slice.call(document.querySelectorAll('.pub-tag')).forEach(function (tag, i) {
    if (/A\*/.test(tag.textContent)) {
      tag.classList.add('is-top');
      tag.style.setProperty('--sheen-delay', (i * 0.4) + 's');
    }
  });

  /* ---- S: spotlight that follows the mouse over a paper ---- */

  pubs.forEach(function (li) {
    li.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = li.getBoundingClientRect();
      li.style.setProperty('--sx', (e.clientX - r.left + 12) + 'px');
      li.style.setProperty('--sy', (e.clientY - r.top + 10) + 'px');
      li.classList.add('is-spot');
    });
    li.addEventListener('pointerleave', function () { li.classList.remove('is-spot'); });
  });

  /* ---- AB: [BibTeX] copies the entry to the clipboard and shows a toast;
     hovering previews its first lines. Cmd/Ctrl/Shift-click still opens the
     file, and so does a plain click where the Clipboard API is missing or
     refuses the write. ---- */
  var bibLinks = document.querySelectorAll('a[href$=".bib"]');
  if (bibLinks.length && navigator.clipboard) {
    var bibCache = {};
    var bibText = function (href) {
      if (!bibCache[href]) {
        bibCache[href] = fetch(href).then(function (r) {
          if (!r.ok) throw new Error(href + ' ' + r.status);
          return r.text();
        }).then(function (t) { return t.trim() + '\n'; });
        bibCache[href].catch(function () { delete bibCache[href]; });
      }
      return bibCache[href];
    };
    var place = function (el, link, above) {
      var r = link.getBoundingClientRect();
      var left = Math.min(r.left + window.scrollX - 12, window.scrollX + document.documentElement.clientWidth - el.offsetWidth - 12);
      el.style.left = Math.max(window.scrollX + 12, left) + 'px';
      el.style.top = (above ? r.top + window.scrollY - el.offsetHeight - 10 : r.bottom + window.scrollY + 8) + 'px';
    };

    var toast = document.createElement('div');
    toast.className = 'bib-toast';
    toast.setAttribute('role', 'status');
    toast.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>BibTeX copied to clipboard</span>';
    document.body.appendChild(toast);
    var peek = document.createElement('pre');
    peek.className = 'bib-peek';
    peek.setAttribute('aria-hidden', 'true');
    document.body.appendChild(peek);
    var toastTimer, peekTimer;

    bibLinks.forEach(function (link) {
      var label = link.querySelector('span') || link;
      link.dataset.label = label.textContent;
      link.title = 'Copy BibTeX';
      link.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(peekTimer);
        peekTimer = setTimeout(function () {
          bibText(link.getAttribute('href')).then(function (t) {
            var lines = t.split('\n');
            peek.textContent = lines.slice(0, 6).join('\n') + (lines.length > 7 ? '\n  ...' : '');
            peek.classList.add('is-on');
            place(peek, link, false);
          });
        }, 250);
      });
      link.addEventListener('pointerleave', function () {
        clearTimeout(peekTimer);
        peek.classList.remove('is-on');
      });
      link.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        var href = link.getAttribute('href');
        var text = bibText(href);
        var write = window.ClipboardItem
          ? navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(function (t) { return new Blob([t], { type: 'text/plain' }); }) })])
          : text.then(function (t) { return navigator.clipboard.writeText(t); });
        write.then(function () {
          peek.classList.remove('is-on');
          label.textContent = 'Copied';
          link.classList.add('is-copied');
          toast.classList.add('is-on');
          place(toast, link, true);
          clearTimeout(toastTimer);
          toastTimer = setTimeout(function () {
            toast.classList.remove('is-on');
            bibLinks.forEach(function (l) {
              l.classList.remove('is-copied');
              (l.querySelector('span') || l).textContent = l.dataset.label;
            });
          }, 2000);
        }, function () { window.location.href = href; });
      });
    });
  }

  /* ---- 8: Arctic sky over Longyearbyen (78.2 N, 15.6 E), under Contact.
     Polar night or midnight sun from the sunrise equation, and the latest
     planetary Kp index from NOAA SWPC, which also sets how strong the
     header aurora glows. ---- */
  /* Each reading is kept in localStorage so a browser asks each service at
     most once per interval: planetary Kp is issued for 3-hour intervals and
     the weather model updates hourly. Pages without the card still read the
     cached values, so the header aurora looks the same on every page. Some
     private modes refuse storage; there is then nothing cached. */
  var KP_AGE = 3 * 3600000, WX_AGE = 3600000;
  var readCache = function (key, maxAge, label) {
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { console.warn('Arctic sky: no cached ' + label + '.', e); }
    return cached && Date.now() - cached.at < maxAge ? cached.v : null;
  };
  var auroraKp = function (kp) { root.style.setProperty('--kp', kp.toFixed(2)); };
  /* calm air keeps the aurora at 0.6x its usual drift; a gale (15 m/s)
     more than doubles it */
  var auroraWind = function (wind) {
    var rate = Math.min(2.4, 0.6 + wind / 8);
    if (aurora && aurora.getAnimations) aurora.getAnimations({ subtree: true }).forEach(function (a) { a.playbackRate = rate; });
  };

  var contactWidget = document.querySelector('.contact-list');
  if (!contactWidget) {
    var kpCached = readCache('kp-reading', KP_AGE, 'Kp index');
    if (kpCached) auroraKp(kpCached.kp);
    var wxCached = readCache('lyr-weather', WX_AGE, 'Longyearbyen weather');
    if (wxCached) auroraWind(wxCached.wind);
  }
  if (contactWidget) {
    var LYR = [78.22, 15.65];
    var dayMs = 864e5;
    var sunState = function (date) {
      var c = sunTimes(date, LYR[0], LYR[1]).cosH;
      return c > 1 ? 'night' : c < -1 ? 'sun' : 'day';
    };
    var daysUntilChange = function (now, state) {
      for (var d = 1; d < 200; d++) {
        if (sunState(new Date(now.getTime() + d * dayMs)) !== state) return d;
      }
      return null;
    };
    var hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Arctic/Longyearbyen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

    var sky = document.createElement('div');
    sky.className = 'arctic-sky';
    sky.innerHTML = '<h4>Arctic sky \u00B7 Longyearbyen 78.2\u00B0N</h4><p class="as-sun"></p>' +
      '<div class="as-kp" hidden><span class="kp-bar" aria-hidden="true"></span><p class="as-kp-text"></p><p class="as-note"></p></div>';
    contactWidget.parentNode.appendChild(sky);

    var now = new Date();
    var state = sunState(now);
    var n = daysUntilChange(now, state);
    var sunText = sky.querySelector('.as-sun');
    if (state === 'night') sunText.textContent = 'Polar night; the sun returns in ' + n + ' days.';
    else if (state === 'sun') sunText.textContent = 'Midnight sun; the sun sets again in ' + n + ' days.';
    else {
      var st = sunTimes(now, LYR[0], LYR[1]);
      sunText.textContent = 'Sun up from ' + hm.format(new Date(st.rise)) + ' to ' + hm.format(new Date(st.set)) + ' local time.';
    }

    var showKp = function (kp, tag) {
      auroraKp(kp);
      var bar = '';
      for (var i = 1; i <= 9; i++) bar += '<i class="' + (i <= Math.round(kp) ? (kp >= 5 && i >= 5 ? 'on storm' : 'on') : '') + '"></i>';
      sky.querySelector('.kp-bar').innerHTML = bar;
      var level = kp >= 5 ? 'geomagnetic storm (G' + Math.min(5, Math.floor(kp) - 4) + ')' : kp >= 4 ? 'active' : kp >= 3 ? 'unsettled' : 'quiet';
      var svalbard = state === 'night' ? 'In the polar night, aurora can show over Svalbard even around noon.'
        : state === 'sun' ? 'Too bright for aurora over Svalbard until the sun sets again.'
        : 'Aurora is possible over Svalbard after dark.';
      sky.querySelector('.as-kp-text').innerHTML = '<b>Kp ' + kp.toFixed(1) + '</b>, ' + level + '. ' + svalbard;
      sky.querySelector('.as-note').textContent = (kp >= 7 ? 'Strong enough that it may be seen from Amsterdam.' : 'Amsterdam usually needs Kp 7 or more.') +
        ' NOAA SWPC, ' + tag.slice(5, 16).replace('T', ' ') + ' UTC';
      sky.querySelector('.as-kp').hidden = false;
    };

    /* 15: current weather in Longyearbyen from Open-Meteo. Falling snow
       there snows inside this card; the wind sets how fast the header
       aurora drifts. */
    var WMO = { 0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog',
      51: 'light drizzle', 53: 'drizzle', 55: 'dense drizzle', 56: 'freezing drizzle', 57: 'freezing drizzle',
      61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain',
      71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'rain showers', 81: 'rain showers',
      82: 'heavy rain showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail' };
    sky.querySelector('.as-sun').insertAdjacentHTML('afterend', '<p class="as-wx" hidden></p>');
    var showWeather = function (w) {
      var snowing = (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86 || w.snowfall > 0;
      var t = Math.round(w.temp);
      var wx = sky.querySelector('.as-wx');
      wx.innerHTML = (t < 0 ? '−' + -t : t) + ' °C, ' + (WMO[w.code] || 'weather code ' + w.code) +
        ', wind ' + Math.round(w.wind) + ' m/s <span>Open-Meteo</span>';
      wx.hidden = false;
      sky.classList.toggle('is-snowing', snowing);
      auroraWind(w.wind);
    };

    var cachedFetch = function (key, maxAge, url, read, show, label) {
      var cached = readCache(key, maxAge, label);
      if (cached) { show(cached); return; }
      fetch(url)
        .then(function (r) {
          if (!r.ok) throw new Error(label + ': HTTP ' + r.status);
          return r.json();
        })
        .then(function (data) {
          var v = read(data);
          show(v);
          try { localStorage.setItem(key, JSON.stringify({ v: v, at: Date.now() })); } catch (e) { console.warn('Arctic sky: could not cache ' + label + '.', e); }
        })
        .catch(function (err) { console.warn('Arctic sky: ' + label + ' unavailable.', err); });
    };

    cachedFetch('kp-reading', KP_AGE,'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
      function (rows) {
        var last = rows[rows.length - 1];
        var kp = Number(last.Kp);
        if (!isFinite(kp)) throw new Error('no Kp in ' + JSON.stringify(last));
        return { kp: kp, tag: last.time_tag };
      },
      function (v) { showKp(v.kp, v.tag); }, 'Kp index');
    cachedFetch('lyr-weather', WX_AGE,'https://api.open-meteo.com/v1/forecast?latitude=' + LYR[0] + '&longitude=' + LYR[1] +
      '&current=temperature_2m,weather_code,wind_speed_10m,snowfall&wind_speed_unit=ms',
      function (d) {
        var c = d.current || {};
        var w = { temp: Number(c.temperature_2m), code: Number(c.weather_code), wind: Number(c.wind_speed_10m), snowfall: Number(c.snowfall) };
        if (!isFinite(w.temp) || !isFinite(w.code) || !isFinite(w.wind)) throw new Error('incomplete reading ' + JSON.stringify(c));
        return w;
      },
      showWeather, 'Longyearbyen weather');
  }

  /* ---- U: easter egg, type "beren" ---- */

  var egg = document.createElement('div');
  egg.className = 'egg';
  egg.setAttribute('aria-hidden', 'true');
  egg.innerHTML = '<div class="egg-sky"></div>' +
    '<blockquote>Not all those who wander are lost.<cite>J.R.R. TOLKIEN</cite></blockquote>';
  document.body.appendChild(egg);
  var typed = '';
  var eggTimer = null;
  var openDoor = null;
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
    typed = (typed + e.key.toLowerCase()).slice(-6);
    if (typed === 'mellon' && openDoor) openDoor();
    if (typed.slice(-5) !== 'beren') return;
    egg.classList.add('is-on');
    clearTimeout(eggTimer);
    eggTimer = setTimeout(function () { egg.classList.remove('is-on'); }, 4200);
  });

  /* ---- 13: "Speak, friend, and enter". Typing "mellon" brings the footer
     into view, draws a door in the far ridge, opens it, and shows two lines
     from Sonnet 18 above it. Escape, the close button or a click elsewhere
     closes it again. The door needs room on the ridge, so wide screens only. */
  var door = footer && footer.querySelector('.ridge-door');
  if (door) {
    var doorCard = document.createElement('div');
    doorCard.className = 'door-card';
    doorCard.setAttribute('role', 'dialog');
    doorCard.setAttribute('aria-label', 'A verse behind the door');
    doorCard.tabIndex = -1;
    doorCard.hidden = true;
    doorCard.innerHTML = '<button type="button" class="door-close" aria-label="Close">×</button>' +
      '<p>Shall I compare thee to a summer’s day?<br>Thou art more lovely and more temperate</p>' +
      '<cite>William Shakespeare, Sonnet 18</cite>';
    document.body.appendChild(doorCard);
    var doorTimers = [];
    var doorReturn = null;
    var later = function (fn, ms) { doorTimers.push(setTimeout(fn, reduce ? 0 : ms)); };

    var placeCard = function () {
      var r = door.getBoundingClientRect();
      var w = doorCard.offsetWidth;
      var left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2));
      doorCard.style.left = (left + window.scrollX) + 'px';
      doorCard.style.top = (r.top + window.scrollY - doorCard.offsetHeight - 14) + 'px';
    };
    var closeDoor = function () {
      if (doorCard.hidden) return;
      doorTimers.forEach(clearTimeout);
      doorTimers = [];
      doorCard.classList.remove('is-on');
      door.classList.remove('is-open');
      later(function () { doorCard.hidden = true; }, 400);
      later(function () { door.classList.remove('is-drawn'); }, 700);
      if (doorReturn && doorReturn.focus) doorReturn.focus({ preventScroll: true });
    };
    openDoor = function () {
      if (!doorCard.hidden || getComputedStyle(door).display === 'none') return;
      doorTimers.forEach(clearTimeout);
      doorTimers = [];
      doorReturn = document.activeElement;
      footer.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
      later(function () { door.classList.add('is-drawn'); }, 500);
      later(function () { door.classList.add('is-open'); }, 1900);
      later(function () {
        doorCard.hidden = false;
        placeCard();
        doorCard.classList.add('is-on');
        doorCard.focus({ preventScroll: true });
      }, 2500);
    };
    doorCard.querySelector('.door-close').addEventListener('click', closeDoor);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDoor(); });
    document.addEventListener('pointerdown', function (e) { if (!doorCard.contains(e.target)) closeDoor(); });
    window.addEventListener('resize', function () { if (!doorCard.hidden) placeCard(); });
  }

  /* ---- X: live time in Amsterdam ----
     Sunrise and sunset come from the NOAA sunrise equation for Amsterdam
     (52.37 N, 4.90 E): daytime between them, evening from sunset until 22:00,
     night otherwise. A second line gives the moon's phase from the Moon-Sun
     elongation (low-precision lunar longitude, Meeus ch. 47), with an icon
     whose lit part follows the phase. */

  var contactList = document.querySelector('.contact-list');
  if (contactList && window.Intl) {
    var clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

    var timeRow = document.createElement('li');
    timeRow.innerHTML = '<span><i class="lt-dot" aria-hidden="true"></i><span class="lt-text"></span></span>';
    contactList.appendChild(timeRow);
    var timeText = timeRow.querySelector('.lt-text');
    var moonRow = document.createElement('span');
    moonRow.className = 'lt-moon';
    moonRow.innerHTML = '<svg class="moon" viewBox="0 0 14 14" aria-hidden="true"><circle class="moon-dark" cx="7" cy="7" r="6"/><path class="moon-lit"/></svg><span></span>';
    timeRow.appendChild(moonRow);
    var moonLit = moonRow.querySelector('.moon-lit');
    var moonText = moonRow.querySelector('span');

    var tick = function () {
      var now = new Date();
      var hm = clock.format(now);
      var sun = sunTimes(now, 52.37, 4.90);
      var phase;
      if (now.getTime() >= sun.rise && now.getTime() < sun.set) phase = ['daytime', '#f5b94a'];
      else if (now.getTime() >= sun.set && +hm.slice(0, 2) < 22 && +hm.slice(0, 2) >= 12) phase = ['evening', '#c3a2f5'];
      else phase = ['night', '#8fb4ff'];
      timeRow.style.setProperty('--lt-color', phase[1]);
      timeText.textContent = hm + ' in Amsterdam, ' + phase[0];
      var moon = moonPhase(now);
      moonLit.setAttribute('d', moonPath(moon.E));
      moonText.textContent = moon.name + ', ' + Math.round(moon.lit * 100) + '% lit';
    };
    tick();
    setInterval(tick, 30000);
  }
})();
