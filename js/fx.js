/* Effects shared by every page. Each one runs only when its element is on
   the page, and every effect respects prefers-reduced-motion. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var header = document.querySelector('.site-header');
  root.classList.add('fx');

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

    /* Animate only while the header is on screen. */
    if ('IntersectionObserver' in window && !reduce) {
      new IntersectionObserver(function (entries) {
        var visible = entries[0].isIntersecting;
        if (visible && !running) { running = true; requestAnimationFrame(draw); }
        if (!visible) running = false;
      }).observe(header);
    }

    size();
    draw();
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
    ridge.querySelectorAll(':scope > svg, .ridge-sky, .ridge-band').forEach(function (el) { el.setAttribute('aria-hidden', 'true'); });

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
  var contactWidget = document.querySelector('.contact-list');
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
      root.style.setProperty('--kp', kp.toFixed(2));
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

    /* One request per tab every 30 minutes: the reading is kept in
       sessionStorage. Some private modes refuse storage; the reading is then
       fetched on every page. */
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem('kp') || 'null'); } catch (e) { console.warn('Arctic sky: no cached Kp.', e); }
    if (cached && Date.now() - cached.at < 30 * 60000) showKp(cached.kp, cached.tag);
    else {
      fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')
        .then(function (r) {
          if (!r.ok) throw new Error('NOAA SWPC ' + r.status);
          return r.json();
        })
        .then(function (rows) {
          var last = rows[rows.length - 1];
          var kp = Number(last.Kp);
          if (!isFinite(kp)) throw new Error('NOAA SWPC: no Kp in ' + JSON.stringify(last));
          showKp(kp, last.time_tag);
          try { sessionStorage.setItem('kp', JSON.stringify({ kp: kp, tag: last.time_tag, at: Date.now() })); } catch (e) { console.warn('Arctic sky: could not cache Kp.', e); }
        })
        .catch(function (err) { console.warn('Arctic sky: Kp index unavailable.', err); });
    }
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
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
    typed = (typed + e.key.toLowerCase()).slice(-5);
    if (typed !== 'beren') return;
    egg.classList.add('is-on');
    clearTimeout(eggTimer);
    eggTimer = setTimeout(function () { egg.classList.remove('is-on'); }, 4200);
  });

  /* ---- X: live time in Amsterdam ----
     Sunrise and sunset come from the NOAA sunrise equation for Amsterdam
     (52.37 N, 4.90 E): daytime between them, evening from sunset until 22:00,
     night otherwise. A second line gives the moon's phase from the Moon-Sun
     elongation (low-precision lunar longitude, Meeus ch. 47), with an icon
     whose lit part follows the phase. */

  var contactList = document.querySelector('.contact-list');
  if (contactList && window.Intl) {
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
      var E = ((moonLon - sunLon) % 360 + 360) % 360;
      var names = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
      return { E: E, lit: (1 - Math.cos(E * rad)) / 2, name: names[Math.floor(((E + 22.5) % 360) / 45)] };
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
