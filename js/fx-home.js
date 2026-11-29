/* Homepage-only effects; js/fx.js runs first and sets up the shared ones. */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- B: masked-diffusion unmasking ----
     Each word starts as a [M] token and is revealed in random order,
     the way a masked diffusion language model fills in a sequence. */

  function tokenize(el) {
    var spans = [];
    Array.prototype.slice.call(el.childNodes).forEach(function (node) {
      if (node.nodeType !== 3) return;
      var frag = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        var s = document.createElement('span');
        s.setAttribute('data-word', part);
        s.textContent = part;
        frag.appendChild(s);
        spans.push(s);
      });
      node.parentNode.replaceChild(frag, node);
    });
    return spans;
  }

  function unmask(spans, duration) {
    if (reduce) return;
    spans.forEach(function (s) {
      s.textContent = '[M]';
      s.classList.add('dm-mask');
    });
    var order = spans.map(function (s, i) { return i; });
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = order[i]; order[i] = order[j]; order[j] = t;
    }
    order.forEach(function (idx, k) {
      setTimeout(function () {
        var s = spans[idx];
        s.classList.remove('dm-mask');
        s.textContent = s.getAttribute('data-word');
      }, 120 + duration * (k + 1) / order.length);
    });
  }

  var nameLink = document.querySelector('.site-header h1 a');
  if (nameLink) {
    var nameTokens = tokenize(nameLink);
    unmask(nameTokens, 900);
    nameLink.addEventListener('mouseenter', function () { unmask(nameTokens, 700); });
  }
  Array.prototype.slice.call(document.querySelectorAll('.prose .kw')).forEach(function (el, i) {
    unmask(tokenize(el), 1400 + i * 60);
  });

  /* ---- N: highlighter sweep over key phrases, one after another ---- */

  var marks = Array.prototype.slice.call(document.querySelectorAll('.hl'));
  if (reduce || !('IntersectionObserver' in window)) {
    marks.forEach(function (m) { m.classList.add('is-lit'); });
  } else {
    var lit = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        setTimeout(function () { e.target.classList.add('is-lit'); }, 300 + marks.indexOf(e.target) * 450);
        lit.unobserve(e.target);
      });
    }, { threshold: 1 });
    marks.forEach(function (m) { lit.observe(m); });
  }

  /* ---- V: "Hello world!" types itself out ---- */

  var hello = document.querySelector('.hello');
  if (hello) {
    var greeting = hello.textContent;
    var caret = document.createElement('span');
    caret.className = 'hello-caret';
    caret.setAttribute('aria-hidden', 'true');
    hello.parentNode.insertBefore(caret, hello.nextSibling);
    if (!reduce) {
      hello.setAttribute('aria-label', greeting);
      hello.textContent = '';
      var shown = 0;
      var typeNext = function () {
        hello.textContent = greeting.slice(0, ++shown);
        if (shown < greeting.length) setTimeout(typeNext, 70 + Math.random() * 60);
      };
      setTimeout(typeNext, 450);
    }
  }

  /* ---- W: the gallery strip loops; the copy is hidden from assistive tech ---- */

  var stripTrack = document.querySelector('.strip-track');
  if (stripTrack && !reduce) {
    var stripRow = stripTrack.querySelector('.strip-row');
    Array.prototype.slice.call(stripRow.children).forEach(function (a) {
      var copy = a.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.setAttribute('tabindex', '-1');
      copy.querySelector('img').alt = '';
      stripRow.appendChild(copy);
    });
    stripTrack.classList.add('is-looping');
  }

  /* ---- 10: There and Back Again. On wide screens a footpath runs down the
     left margin from "There" past every section heading to the mountains in
     the footer ("and back again"). The stretch already read turns aurora
     coloured and a lantern marks the reading position. ---- */
  var mainCol = document.querySelector('.column-main');
  var footerEl = document.querySelector('.site-footer');
  if (mainCol && footerEl && window.SVGPathElement) {
    var NS = 'http://www.w3.org/2000/svg';
    var trail = document.createElementNS(NS, 'svg');
    trail.setAttribute('class', 'trail');
    trail.setAttribute('aria-hidden', 'true');
    trail.innerHTML =
      '<defs><linearGradient id="trail-grad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#7fe0b8"/><stop offset="0.5" stop-color="#8fb4ff"/><stop offset="1" stop-color="#c3a2f5"/>' +
      '</linearGradient></defs>' +
      '<path class="trail-todo"/><path class="trail-done" stroke="url(#trail-grad)"/><g class="trail-stops"></g>' +
      '<text class="trail-from">There</text><text class="trail-to">and back again</text>' +
      '<circle class="trail-glow" r="12"/><circle class="trail-lamp" r="4.5"/>';
    document.body.appendChild(trail);
    var todo = trail.querySelector('.trail-todo');
    var done = trail.querySelector('.trail-done');
    var stopsG = trail.querySelector('.trail-stops');
    var lamp = trail.querySelector('.trail-lamp');
    var glow = trail.querySelector('.trail-glow');
    var total = 0, stops = [], ticking = false;

    /* layout positions; offsetTop ignores the entrance transforms (T) that
       are still running when the path is first built */
    var docTop = function (el) {
      var y = 0;
      for (; el; el = el.offsetParent) y += el.offsetTop;
      return y;
    };

    var build = function () {
      var left = mainCol.getBoundingClientRect().left + window.scrollX;
      var on = left >= 130 && window.innerWidth > 1000;
      trail.style.display = on ? '' : 'none';
      if (!on) return;
      var x = left - 64;
      var top = docTop(mainCol) + 24;
      var bottom = docTop(footerEl) + 52;
      var pts = [[x, top]];
      document.querySelectorAll('.prose h2').forEach(function (h, i) {
        pts.push([x + (i % 2 ? -18 : 16), docTop(h) + 12]);
      });
      pts.push([x, bottom]);
      var d = 'M' + pts[0][0] + ' ' + pts[0][1];
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], my = (a[1] + b[1]) / 2;
        d += 'C' + a[0] + ' ' + my + ' ' + b[0] + ' ' + my + ' ' + b[0] + ' ' + b[1];
      }
      trail.setAttribute('width', x + 120);
      trail.setAttribute('height', bottom + 40);
      todo.setAttribute('d', d);
      done.setAttribute('d', d);
      total = done.getTotalLength();
      done.style.strokeDasharray = total;
      stopsG.innerHTML = pts.slice(1, -1).map(function (p) {
        return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.2"/>';
      }).join('');
      stops = Array.prototype.slice.call(stopsG.children);
      var from = trail.querySelector('.trail-from'), to = trail.querySelector('.trail-to');
      from.setAttribute('x', x - 20); from.setAttribute('y', top - 10);
      to.setAttribute('x', x - 44); to.setAttribute('y', bottom - 14);
      place();
    };

    /* the path only ever moves down the page, so the reading position
       maps to a length by bisection on y */
    var place = function () {
      ticking = false;
      if (!total) return;
      var target = window.scrollY + window.innerHeight * 0.45;
      var lo = 0, hi = total;
      for (var k = 0; k < 22; k++) {
        var mid = (lo + hi) / 2;
        if (done.getPointAtLength(mid).y < target) lo = mid; else hi = mid;
      }
      var p = done.getPointAtLength(lo);
      done.style.strokeDashoffset = total - lo;
      lamp.setAttribute('cx', p.x); lamp.setAttribute('cy', p.y);
      glow.setAttribute('cx', p.x); glow.setAttribute('cy', p.y);
      stops.forEach(function (c) { c.classList.toggle('is-passed', +c.getAttribute('cy') <= p.y); });
    };

    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(place); }
    }, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(build).observe(document.body);
    else window.addEventListener('resize', build);
    if (document.fonts) document.fonts.ready.then(build);
    build();
  }

  /* ---- 11: quotes one at a time, written out as if in ink. Each line of
     the current quote is uncovered left to right, one after another; the
     attribution follows. Clicking the card or a dot moves to another
     quote. Without this script every quote is listed. ---- */
  var quoteBox = document.querySelector('blockquote.quote');
  if (quoteBox) {
    var quotes = Array.prototype.filter.call(quoteBox.children, function (el) {
      return !el.hidden && (el.tagName === 'P' || el.classList.contains('quote-poem'));
    });
    if (quotes.length > 1) {
      /* every <br>-separated line becomes its own block so it can be inked
         on its own */
      quotes.forEach(function (q) {
        (q.tagName === 'P' ? [q] : Array.prototype.slice.call(q.querySelectorAll('p'))).forEach(function (para) {
          var parts = para.innerHTML.split(/<br\s*\/?>\s*/i);
          para.innerHTML = parts.map(function (line) { return '<span class="ink-line">' + line + '</span>'; }).join('');
        });
        q.classList.add('quote-item');
      });
      var dots = document.createElement('div');
      dots.className = 'quote-dots';
      quotes.forEach(function (q, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', 'Quote ' + (i + 1) + ' of ' + quotes.length);
        dots.appendChild(b);
      });
      quoteBox.appendChild(dots);
      quoteBox.classList.add('is-carousel');
      var current = -1;

      var showQuote = function (i) {
        current = (i + quotes.length) % quotes.length;
        quotes.forEach(function (q, k) { q.classList.toggle('is-current', k === current); });
        Array.prototype.forEach.call(dots.children, function (b, k) {
          b.setAttribute('aria-current', k === current ? 'true' : 'false');
        });
        var lines = quotes[current].querySelectorAll('.ink-line');
        var delay = 0;
        Array.prototype.forEach.call(lines, function (line) {
          line.classList.remove('is-inked');
          void line.offsetWidth;
          var dur = Math.min(2, 0.45 + line.textContent.length * 0.018);
          line.style.animationDuration = dur + 's';
          line.style.animationDelay = delay + 's';
          line.classList.add('is-inked');
          delay += dur * 0.6;
        });
        var cite = quotes[current].querySelector('cite');
        if (cite) cite.style.animationDelay = delay + 's';
      };

      dots.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        e.stopPropagation();
        showQuote(Array.prototype.indexOf.call(dots.children, b));
      });
      quoteBox.addEventListener('click', function () {
        if (window.getSelection && String(window.getSelection())) return;
        showQuote(current + 1);
      });

      /* the first quote starts writing when the card comes into view */
      if ('IntersectionObserver' in window) {
        quotes[0].classList.add('is-current');
        var seen = new IntersectionObserver(function (entries) {
          if (entries[0].isIntersecting) {
            seen.disconnect();
            if (current < 0) showQuote(0);
          }
        }, { threshold: 0.6 });
        seen.observe(quoteBox);
      } else showQuote(0);
    }
  }
})();
